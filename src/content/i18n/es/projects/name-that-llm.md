---
title: "Name That LLM"
venue: "Competición de Kaggle 2026 · participación individual"
summary: "Mi participación en una competición de Kaggle que consiste en distinguir entre 18 modelos de lenguaje punteros a partir de un pasaje de solo 40 a 250 palabras. Mi mejor sistema combina rasgos léxicos, estilísticos y neuronales con tres adaptadores LoRA post-entrenados sobre Qwen3-4B. Alcanzó un 56,5 % de exactitud equilibrada en la clasificación pública, frente al 35,2 % de mi primera versión."
---

¿Se puede saber cuál de 18 modelos de lenguaje punteros escribió un pasaje de 40 a 250 palabras? Trabajé en esta competición de Kaggle entre noviembre y diciembre de 2026. Las cifras son de exactitud equilibrada salvo que se indique lo contrario. La competición sigue abierta hasta el 14 de enero de 2027, así que el código es privado hasta entonces.

## Cómo mejoró el sistema

| Versión | Cambio principal | Clasificación pública |
| --- | --- | ---: |
| V1 | Huellas dispersas de palabras y caracteres | 35,2 % |
| V2 | Un corpus externo más amplio de textos escritos por modelos | 40,5 % |
| V3.6 | Un clasificador general y refinadores para cada familia de modelos | 44,7 % |
| V3.7-Q | Varias vistas de rasgos de Qwen, con cabezales aprendidos | 52,1 % |
| **V3.8** | **Híbrido con tres adaptadores post-entrenados de Qwen3-4B** | **56,5 %** |

## El sistema final

V3.8 combina dos partes. La primera, V3.7-Q, une rasgos léxicos, estilísticos, neuronales y de tokens causales. La segunda es un modelo Qwen3-4B con tres adaptadores LoRA, uno por cada partición agrupada por prompt, cuyas probabilidades se promedian. La predicción final pondera ambas partes 70/30.

El desarrollo usó 204.253 pasajes externos, verificados por hash, y 2.159 ejemplos oficiales repartidos en tres particiones agrupadas por prompt. Con predicciones fuera de partición, el híbrido alcanzó un 59,8 %, frente al 55,3 % de los adaptadores solos. Esa mezcla se ajustó con los mismos datos de desarrollo, así que la cifra no es una prueba independiente.

## Qué más probé

- **Negativos difíciles con el mismo prompt:** una mejora pequeña, 56,8 % frente a 56,0 % en una partición.
- **Un especialista en Gemini:** mejor dentro de su familia de modelos, 65,6 % frente a 62,5 %, pero con poca ganancia global.
- **Ajuste fino completo de ModernBERT:** 50,3 % en una partición, y aportó poco al híbrido.
- **Un modelo de lenguaje por bytes para cada autor:** 27,5 % en una partición, así que lo descarté.
- **Un lector Qwen3-8B más grande:** 55,9 % en un conjunto reservado, sin mejora medida al combinarlo con el pipeline público de la comunidad.

El pipeline público de la comunidad obtiene un 75,6 % en la clasificación. Es trabajo de otros participantes de Kaggle, no mío; lo estudié por separado y no logré superarlo.

## Métodos

TF-IDF de palabras y caracteres, estilometría, estadísticas de tokens causales, post-entrenamiento con LoRA y QLoRA, ajuste fino de ModernBERT, entrenamiento con PyTorch/XLA en TPU v5e-8, validación cruzada agrupada por prompt, mezcla de probabilidades fuera de partición y pruebas bootstrap pareadas.
