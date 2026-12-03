# MaryTTS

Da a Gladys una voz libre y local con **MaryTTS**, el servidor de síntesis de
voz de código abierto del DFKI (centro alemán de investigación en inteligencia
artificial) y de la Universidad del Sarre. Funciona en una máquina de su red,
sin Internet ni tarjeta gráfica: los textos se quedan en casa. Los anuncios de
las escenas se dicen con él en sus altavoces.

## Lo que obtiene

- Una **voz para Gladys** (Gladys 5.3.0 o posterior): una vez elegida, la
  acción de escena **Hablar en un altavoz** habla con MaryTTS en sus altavoces
  (Sonos, Google Cast, AirPlay…).
- Voces **francesas, inglesas y alemanas** (MaryTTS no tiene voz española: vea
  Límites). Cada usuario oye su idioma, con la voz elegida para él.
- **Una voz por idioma**, entre las instaladas en su servidor (la primera del
  idioma por defecto), una **velocidad** y un **efecto de audio** opcional
  (robot, susurro, estadio, coro, piloto de caza).
- Los botones **Probar la voz**, **Mostrar las voces** y **Comprobar el
  servidor** en la configuración.
- Dos disparadores de escena: **Servidor MaryTTS no disponible** y **Servidor
  MaryTTS de vuelta**, por ejemplo para recibir un aviso cuando los anuncios ya
  no se pueden decir.

## Antes de empezar

- Inicie un servidor MaryTTS 5.x en una máquina de su red. Lo más sencillo es
  la imagen Docker de la comunidad, que ya incluye voces francesas, inglesas y
  alemanas (unos 400 MB, 500 MB de memoria):
  `docker run -d --restart unless-stopped -p 59125:59125 synesthesiam/marytts:5.2`.
- O instale MaryTTS a mano desde
  [github.com/marytts/marytts](https://github.com/marytts/marytts) (Java) y
  añada voces con su instalador.
- El servidor escucha en el puerto **59125**. Su página web en
  `http://<host>:59125` permite probar las voces.
- Sin relación con el DFKI ni con el proyecto MaryTTS.

## Configuración

1. Instale la integración y abra su pestaña **Configuración**.
2. **Dirección del servidor**: la dirección de su servidor MaryTTS, por ejemplo
   `http://<host>:59125`. Un simple `host:puerto` se completa con `http://`.
3. **Voz para el francés / el inglés / el alemán / el español** (opcional): el
   nombre de una voz instalada en el servidor, por ejemplo `upmc-pierre-hsmm`,
   `cmu-slt-hsmm` o `dfki-pavoque-neutral-hsmm`. Vacío: la primera voz del
   servidor en ese idioma.
4. **Velocidad** (mucho más lenta a mucho más rápida) y **Efecto de audio**
   (ninguno por defecto).
5. Guarde y pulse **Mostrar las voces** para ver las voces del servidor,
   **Comprobar el servidor** para ver su versión, y **Probar la voz** para
   comprobar que vuelve un clip (segundos de sonido y tiempo empleado; el botón
   no lo reproduce).
6. Abra **Integraciones → Inteligencia artificial** y elija MaryTTS en la
   tarjeta **Voz**.

## Uso en las escenas

Añada una acción **Hablar en un altavoz** a una escena, elija un altavoz y
escriba el texto. Gladys pide el clip a esta integración y lo sirve al altavoz
en su red local.

Los disparadores **Servidor MaryTTS no disponible** (el servidor ya no
responde) y **Servidor MaryTTS de vuelta** inician una escena, por ejemplo para
enviarle un mensaje. El servidor se comprueba cada 5 minutos.

El asistente de voz de Gladys sigue siendo de texto con una integración de
voz: su página funciona en HTTPS, y el clip se sirve en la red local en HTTP,
lo que el navegador bloquea. Es un límite de Gladys, el mismo para todas las
integraciones de voz.

## Límites

- **No hay voz española** en MaryTTS: un anuncio en español falla, salvo que
  elija una voz cualquiera en **Voz para el español** (leerá entonces el
  español con su propio acento).
- Las voces de MaryTTS son claras pero sintéticas, más antiguas que las voces
  neuronales.
- **Gladys espera 30 segundos** el clip. MaryTTS es rápido: medido, 0,3 s para
  una frase, de 7 a 15 s para los 2000 caracteres que Gladys permite.
- Los clips son WAV (16 o 48 kHz según la voz). Gladys rechaza los clips de más
  de 5 MB: un clip más largo se remuestrea a una frecuencia menor.
- Un clip ya hecho (mismo texto, voz, velocidad y efecto) se guarda en memoria
  (los 16 últimos), y un anuncio en varios altavoces solo consulta el servidor
  una vez.
- La velocidad pasa por SSML; el efecto lo aplica MaryTTS a todo el clip.

## Solución de problemas

- La **Supervisión** indica si el servidor responde, su versión y su número de
  voces.
- Un anuncio fallido se escribe en los **registros** de la integración, con la
  razón dada por el servidor (voz no instalada, sin respuesta a tiempo…). El
  texto dicho nunca se escribe.
- «No se puede acceder»: compruebe la dirección y el puerto (59125 por
  defecto), y que el puerto del contenedor esté publicado.
- «No está instalada»: el nombre de la voz tiene un error, o la voz se retiró
  del servidor. **Mostrar las voces** da los nombres exactos.
- Más detalles en debug: ponga el nivel de registro de la integración en debug.
