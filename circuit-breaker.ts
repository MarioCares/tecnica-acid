interface Sale {
  externalId: string;
  campaignId: string;
  amount: number;
}

// Simulación de una plataforma externa
class ExternalCampaignApi {
  private available = false;

  setAvailable(available: boolean): void {
    this.available = available;
  }

  register(sale: Sale): Promise<unknown> {
    console.log(`[API EXTERNA] Procesando ${sale.externalId}`);

    return new Promise((resolve, reject) => {
      setTimeout(() => {
        if (!this.available) {
          reject(new Error('503: Service Unavailable'));
          return;
        }

        resolve({
          status: 'REGISTERED',
          externalId: sale.externalId,
        });
      }, 500);
    });
  }
}

// TODO: implementar el Circuit Breaker en esta clase.
// No modificar el proveedor simulado ni las verificaciones.

/** Tipos para manejar estado de circuito */
type CircuitState = "CLOSED" | "OPEN" | "HALF_OPEN";

class CampaignService {
  /** Circuito comienza cerrado */
  private state: CircuitState = "CLOSED";
  /** Contador para fallas */
  private failureCount = 0;
  /** Registra cuándo (tiempo) se rompió el circuito */
  private openedAt = 0;
  /** Asegura que cada cambio de estado corresponda a su "propio" ciclo de vida */
  private generation = 0;

  constructor(
    private readonly externalApi: ExternalCampaignApi,
    private readonly cooldownMs = 5000,
    private readonly failureThreshold = 3,
  ) { }

  async registerSale(sale: Sale): Promise<unknown> {
    /** Flag que determina si la llamada actual es o no una de prueba */
    let isProbe = false;

    if (this.state === "OPEN") {
      /** Tiempo transcurrido desde que se rompió el circuito */
      const elapsed = Date.now() - this.openedAt;

      /** Aún no han pasado X segundos (según parámetro constructor) */
      if (elapsed < this.cooldownMs) {
        throw new Error("Circuit breaker is open");
      }

      this.transitionTo("HALF_OPEN");
      /** La petición será de prueba */
      isProbe = true;
    } else if (this.state === "HALF_OPEN") {
      throw new Error("Circuit breaker is recovering");
    }

    const generation = this.generation;

    try {
      const result = await this.externalApi.register(sale);

      /** Camino "feliz". Reseteamos contador si estamos en el mismo ciclo de vida */
      if (generation === this.generation) {
        this.failureCount = 0;
        this.transitionTo("CLOSED");
      }

      return result;
    } catch (error) {
      /** Petición falló. Mismo ciclo de vida */
      if (generation === this.generation) {
        this.failureCount++;

        /** Si es petición de prueba o pasamos el límite de intentos, rompemos circuito */
        if (
          isProbe ||
          this.failureCount >= this.failureThreshold
        ) {
          this.openedAt = Date.now();
          this.transitionTo("OPEN");
        }
      }

      throw error;
    }
  }

  /** Centralizamos el cambio de estado y un log */
  private transitionTo(nextState: CircuitState): void {
    /** Mismo estado, salimos. */
    if (this.state === nextState) {
      return;
    }

    const previousState = this.state;

    this.state = nextState;
    this.generation++;

    console.info(
      `Circuit breaker: ${previousState} -> ${nextState}`,
    );
  }
}

// Verificaciones del ejercicio. No modificar.
import assert from 'node:assert/strict';

class CountingApi extends ExternalCampaignApi {
  calls = 0;

  override register(sale: Sale): Promise<unknown> {
    this.calls++;
    return super.register(sale);
  }
}

const sleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

const sale: Sale = {
  externalId: 'SALE-001',
  campaignId: 'CAMPAIGN-001',
  amount: 150000,
};

const COOLDOWN = 5000;

async function verifyOpening() {
  const api = new CountingApi();
  const service = new CampaignService(api, COOLDOWN, 3);

  for (let i = 0; i < 3; i++) {
    await assert.rejects(service.registerSale(sale), /503/);
  }
  await assert.rejects(service.registerSale(sale));
  await assert.rejects(service.registerSale(sale));
  assert.equal(api.calls, 3, 'Las solicitudes 4 y 5 no deben invocar la API');

  // Pasó el cooldown: el proveedor continúa caído. Una sola prueba.
  await sleep(COOLDOWN + 100);
  const failed = await Promise.allSettled(
    [1, 2, 3].map(() => service.registerSale(sale)),
  );
  assert.equal(failed.filter(r => r.status === 'rejected').length, 3);
  assert.equal(api.calls, 4, 'Solo una solicitud puede probar el proveedor');

  // La prueba fallida reabre el circuito durante otros cinco segundos.
  await assert.rejects(service.registerSale(sale));
  assert.equal(api.calls, 4, 'La reapertura debe bloquear llamadas');

  console.log('Esperando recuperación...');
  await sleep(COOLDOWN + 100);
  api.setAvailable(true);

  const recovered = await Promise.allSettled(
    [1, 2, 3].map(() => service.registerSale(sale)),
  );
  assert.equal(recovered.filter(r => r.status === 'fulfilled').length, 1);
  assert.equal(api.calls, 5, 'Solo una prueba simultánea debe llegar a la API');
  await service.registerSale(sale);
  assert.equal(api.calls, 6, 'El éxito debe restablecer la operación normal');
}

async function verifyCounterReset() {
  const api = new CountingApi();
  const service = new CampaignService(api, COOLDOWN, 3);

  for (let i = 0; i < 2; i++) {
    await assert.rejects(service.registerSale(sale), /503/);
  }
  api.setAvailable(true);
  await service.registerSale(sale);
  api.setAvailable(false);
  for (let i = 0; i < 2; i++) {
    await assert.rejects(service.registerSale(sale), /503/);
  }
  // El circuito debe seguir CLOSED: la siguiente llamada llega a la API.
  api.setAvailable(true);
  await service.registerSale(sale);
  assert.equal(api.calls, 6, 'Un éxito reinicia la racha de fallas');
}

async function verifyConfiguration() {
  const api = new CountingApi();
  const service = new CampaignService(api, COOLDOWN, 2);
  await assert.rejects(service.registerSale(sale), /503/);
  await assert.rejects(service.registerSale(sale), /503/);
  await assert.rejects(service.registerSale(sale));
  assert.equal(api.calls, 2, 'El umbral configurado debe respetarse');
}

async function main() {
  const cases = [
    ['Apertura, concurrencia, reapertura y recuperación', verifyOpening],
    ['Reinicio de fallas consecutivas', verifyCounterReset],
    ['Umbral configurable', verifyConfiguration],
  ] as const;
  let failed = 0;
  for (const [label, test] of cases) {
    try {
      await test();
      console.log('OK:', label);
    } catch (error) {
      failed++;
      console.error('FALLO:', label, error instanceof Error ? error.message : error);
    }
  }
  console.log(`Resultado: ${cases.length - failed}/${cases.length} escenarios aprobados`);
  if (failed) process.exitCode = 1;
}

main();
