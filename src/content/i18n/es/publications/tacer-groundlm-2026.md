---
title: "Safe Adaptive Context and TACER: Task-Aware Evidence Routing for Token-Efficient Retrieval-Augmented Generation"
venue: "GroundLM 2026 (taller de EMNLP 2026), Budapest, pp. 418–433"
summary: "Dos controladores de contexto para la generación aumentada por recuperación (RAG) que deciden cuánta evidencia recuperada enviar al generador, y en qué forma, manteniendo la calidad de las respuestas cerca de una referencia fija con los diez primeros documentos."
---

A partir de los mismos diez documentos candidatos recuperados al principio, ¿puede un sistema RAG decidir cuánta
evidencia enviar al generador, y en qué forma, manteniendo la calidad de las respuestas cerca de una referencia
fija con los diez primeros documentos?

- **Safe Adaptive Context** empieza con poca evidencia y la amplía cuando la respuesta generada parece débil o sin
  respaldo.
- **TACER** (encaminamiento de la evidencia según la tarea) lo amplía eligiendo entre evidencia compacta y un
  contexto más amplio y seguro, a partir de señales de la recuperación y de la cobertura de la evidencia.

En la prueba de estrés con referencias externas (500 consultas, cinco conjuntos de datos), TACER redujo el consumo
de tokens informado por el proveedor en un 60,4 % y conservó el 99,4 % del F1 de las respuestas de Fixed Top-10.
Es un resultado para ese escenario de evaluación, no una garantía general de eficiencia: la contribución es una
eficiencia práctica que preserva la calidad gracias a un control del contexto que tiene en cuenta la tarea, no una
mejora universal de la calidad.

El trabajo incluye también herramientas de evaluación y un estudio de anotación humana de 120 respuestas, con
análisis de acuerdo entre anotadores y de errores. Soy el primer autor.
