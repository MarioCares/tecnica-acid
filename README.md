# Prueba técnica en vivo – Circuit Breaker

**Cliente:** Cencosud Media  
**Posición:** Backend Semi Senior — Integraciones  
**Stack:** TypeScript / Node.js  
**Duración:** 30–35 minutos de código

## Contexto y objetivo

El autoservicio envía ventas publicitarias a la plataforma de campañas. Cuando esta última deja de responder correctamente, la integración continúa realizando solicitudes y consume recursos innecesariamente.

Corregir la clase `CampaignService` aplicando Circuit Breaker. El proveedor se representa mediante una promesa con latencia de 500 ms y disponibilidad configurable. No se requiere infraestructura, HTTP real ni base de datos.

## Requisitos

1. Inicializar el circuito en `CLOSED`.
2. Abrir el circuito en `OPEN` al alcanzar tres fallas consecutivas del proveedor.
3. Mientras está abierto, rechazar las llamadas sin invocar al proveedor.
4. Transcurridos cinco segundos desde la apertura, la próxima solicitud (no un temporizador autónomo) debe pasar el circuito a `HALF_OPEN`.
5. En `HALF_OPEN`, permitir exactamente una solicitud de prueba. Rechazar inmediatamente las demás solicitudes concurrentes; no deben esperar el resultado ni invocar el proveedor.
6. Si la prueba tiene éxito, cerrar el circuito y reiniciar el contador.
7. Si la prueba falla, reabrir el circuito e iniciar un nuevo período de espera.
8. Una operación exitosa en `CLOSED` interrumpe la racha de fallas.
9. Propagar los errores al llamador y registrar cambios de estado. El umbral y el tiempo deben ser configurables.

## Restricciones

- Modificar solo `CampaignService`. No modificar el proveedor simulado ni las verificaciones.
- Usar TypeScript sin una librería externa de Circuit Breaker.
- Mantener los parámetros del constructor: proveedor, tiempo de espera en milisegundos y umbral de fallas.
- Durante la fase evaluada no se permite IA generativa. Se permite consultar documentación técnica y utilizar el editor normal. El entrevistador puede habilitar IA en una fase adicional, informándolo antes y registrándolo por separado.

## Preparación y ejecución

El entrevistador debe tener el proyecto instalado antes de empezar.

```bash
mkdir prueba-circuit-breaker
cd prueba-circuit-breaker
npm init -y
npm install -D typescript tsx @types/node
```

Guardar el archivo base `circuit-breaker-v2.ts` en esa carpeta.

```bash
npx tsx circuit-breaker.ts
```

Con pnpm (alternativa):

```bash
pnpm init
pnpm add -D typescript tsx @types/node
pnpm exec tsx circuit-breaker.ts
```

## Qué verifican las pruebas incluidas

| Escenario                                                                     | Resultado esperado                                |
| ----------------------------------------------------------------------------- | ------------------------------------------------- |
| Tres fallas y dos nuevas solicitudes                                          | Solo tres llamadas externas                       |
| Tres solicitudes simultáneas después del cooldown, proveedor caído            | Solo una llega al proveedor; las tres se rechazan |
| Solicitud inmediata tras prueba fallida                                       | No se invoca al proveedor                         |
| Tres solicitudes simultáneas después del nuevo cooldown, proveedor recuperado | Solo una prueba tiene éxito                       |
| Solicitud posterior a recuperación                                            | Se procesa normalmente                            |
| Dos fallas, un éxito, dos fallas y un nuevo éxito                             | El circuito sigue cerrado                         |
| Configuración con umbral dos                                                  | La tercera solicitud no llega al proveedor        |

El código inicial está incompleto: es normal que las pruebas fallen antes de implementar el patrón. La ejecución final debe mostrar tres escenarios aprobados. El primer grupo incluye dos esperas reales de cinco segundos.

## Cierre de la entrevista

Explicar las decisiones de implementación y defender el comportamiento ante concurrencia. El entrevistador puede solicitar una modificación en vivo y plantear escenarios adicionales sobre errores HTTP, operaciones pendientes y proveedores que no responden.

Si se dispone de solo 20 minutos, priorizar apertura, bloqueo, recuperación exitosa, reinicio del contador y configuración. La exclusión de solicitudes concurrentes y la reapertura por prueba fallida podrán discutirse oralmente; aclarar al inicio que no se penalizará su falta de implementación. Las verificaciones completas pueden seguir indicando un fallo en esos casos.
