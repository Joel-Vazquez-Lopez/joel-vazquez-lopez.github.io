---
title: "AIneas"
summary: "Un recomendador de música, libros y cine que funciona en el navegador. Elige un estado de ánimo o un título y ajusta las sugerencias con tus valoraciones. La beta pública no requiere una cuenta."
---

<h2 id="demo-video">Tres peticiones, una sesión</h2>

Primero, jazz tranquilo. Después, más energía sin dejar el jazz. Al final, solo piano, sin batería. Michael ajusta la selección con cada petición.

<video controls playsinline preload="none" width="100%" poster="/video/aineas-dj.jpg" aria-labelledby="demo-video">
  <source src="/video/aineas-dj.mp4" type="video/mp4">
  <track kind="captions" src="/video/aineas-dj.vtt" srclang="en" label="English">
  <a href="/video/aineas-dj.mp4">AIneas DJ (MP4)</a>
</video>

Esta recreación de una prueba local conserva los tiempos de respuesta del prototipo. La voz del oyente es sintética y la música es original. La beta pública usa otro catálogo y otra interfaz.

## ¿Qué cambia cuando cambia tu estado de ánimo?

A alguien que disfruta del rock puede apetecerle algo tranquilo de camino a casa. Creé AIneas para explorar cómo respetar esa petición sin perder de vista lo que ha gustado en otras ocasiones.

[Prueba la beta pública en inglés](/aineas/) con «rock for the drive home». Marca una canción con *Like*, descarta otra con *Pass* y pulsa *Refresh*. Cada sugerencia incluye una explicación. En *My taste* puedes revisar o borrar tus valoraciones.

## Cómo lo construí

El sistema filtra las canciones por estilo, época, estado de ánimo y actividad. Da más peso a las valoraciones de la misma actividad y reduce las repeticiones de artistas y estilos. La versión local permite añadir una voz neuronal para presentar archivos de audio del usuario.

Para libros y películas, un modelo de regresión logística aprende el peso de cada etiqueta a partir de las valoraciones. Una medida de similitud permite buscar obras parecidas a un título concreto. También se conserva el [cuaderno original sobre literatura multilingüe](https://github.com/Joel-Vazquez-Lopez/aineas/blob/main/aineas_prototype.ipynb).

## Qué evalúa la beta

La colección incluye 100 referencias musicales, 80 libros y 80 películas. Las [pruebas](https://github.com/Joel-Vazquez-Lopez/aineas/tree/main/tests) comprueban los filtros, el aprendizaje a partir de valoraciones y la variedad. Queda por medir si los usuarios prefieren estas recomendaciones frente a un sistema de referencia.
