# Disponibilidad de tiendas: dashboard con asistente de IA

Aplicación web que muestra el historial de tiendas visibles de Rappi (1 al 11 de febrero de 2026), detecta caídas anómalas y responde preguntas sobre los datos en lenguaje natural.

## Qué traen los datos

La prueba describe registros de cambios online/offline por tienda. El archivo entregado contiene otra cosa: 201 CSV con **una sola serie agregada**, `synthetic_monitoring_visible_stores`, medida cada 10 segundos. No hay identificador de tienda, ciudad ni estado.

| | |
|---|---|
| Mediciones | 69.128 (67.141 únicas; los solapes entre archivos coinciden) |
| Rango | 1-feb-2026 06:11 a 11-feb-2026 15:00, hora de Colombia |
| Huecos | Casi todas las noches de 00:07 a 06:10, y el 8-feb de 19:01 a 19:58 |

Por eso las métricas se adaptaron en lugar de inventar tiendas:

| Idea original | Métrica usada |
|---|---|
| Total de tiendas | Pico y promedio de tiendas visibles |
| % de tiempo online | **Índice de disponibilidad**: valor real ÷ mediana de los otros días en el mismo minuto |
| Cambios a offline | **Caídas anómalas**: descenso de 10 % o más frente a la hora previa, ajustado por la curva esperada, durante 3 minutos o más |
| Duración offline | Duración de esas caídas |
| Ranking de tiendas | Ranking de caídas y comparación entre días |

## Hallazgos

- La caída más grave fue el 10 de febrero, de 15:24 a 16:40 (77 min): bajó 71,2 % hasta 1,66 millones.
- Hubo 4 caídas anómalas, con una duración promedio de 24,5 minutos.
- El día más bajo frente a lo normal fue el lunes 2 de febrero, con un índice de 76,3 %. Fue un día flojo completo, no una caída brusca.

## Cómo correrlo

Requiere Node 22.18 o superior.

```bash
npm install
cp .env.example .env.local   # y agrega tu GEMINI_API_KEY
npm run dev                  # http://localhost:3000
npm test                     # pruebas de métricas y contexto
```

`data/series.json` ya está generado. Para rehacerlo, descomprime los CSV en `data/raw/x/` y ejecuta `npm run data`.

## Arquitectura

```
CSV (201) ── scripts/build-data.mjs ──> data/series.json (1 valor por minuto)
                                              │
                                       lib/metrics.ts
                                   (única fuente de cálculo)
                                     │                  │
                              Dashboard            lib/context.ts
                              (navegador)               │
                                              app/api/chat ──> Gemini
```

- **Los números los calcula el código, no el modelo.** Gemini recibe las cifras ya calculadas y sólo redacta la respuesta.
- **Una sola librería de métricas** para el dashboard y el chat, de modo que no se contradigan.
- **Contexto según la pregunta:** si menciona una fecha se agrega el detalle de ese día, y si menciona una hora, el valor exacto de ese minuto.
- **El asistente actúa sobre el dashboard.** Gemini responde en JSON con un texto y una acción opcional: mover los filtros («muéstrame la caída más grave») o proponer una vista. El servidor valida las fechas y horas antes de aplicarla, y el usuario puede deshacerla.
- **La clave vive sólo en el servidor.** La ruta valida la entrada y limita las preguntas por minuto.
- **Respaldo en cadena:** `gemini-3.5-flash-lite`, luego `gemini-3.1-flash-lite` y luego `gemini-3.8-flash`. Si uno falla o no contesta en 3 segundos, el siguiente se lanza en paralelo y gana la primera respuesta válida. Los «lite» van primero porque respondieron de forma más estable en la capa gratuita. Si los tres fallan, el servidor muestra cifras calculadas y avisa que no es una respuesta de la IA.

Tecnologías: Next.js, TypeScript, Tailwind CSS, Recharts y la API de Gemini.

## Uso de IA

- **Claude Code** para inspeccionar los datos, construir la aplicación y probarla.
- **Gemini** para el asistente conversacional.

## Límites

- Los archivos no definen la métrica. Un pico de 6,19 millones sugiere que podría no equivaler a tiendas únicas; conviene confirmarlo con el equipo dueño del monitoreo.
- Con 11 días, cada día de la semana tiene 1 o 2 muestras: no alcanza para afirmar patrones semanales.
- Los datos no explican la causa de las caídas.
- Los umbrales de 10 % y 3 minutos son una decisión de análisis y deberían ajustarse con el equipo de operaciones.
- Sólo se buscan caídas cuando se esperan al menos 500 mil tiendas visibles y hay 20 minutos previos para comparar: en la práctica, desde poco después de las 9:00. Con menos tiendas los porcentajes no son confiables, y la app muestra «No evaluable».
- El límite de preguntas es por instancia del servidor, no global.
