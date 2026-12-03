# MaryTTS

Donne à Gladys une voix libre et locale avec **MaryTTS**, le serveur de synthèse
vocale open source du DFKI (centre allemand de recherche en intelligence
artificielle) et de l'université de la Sarre. Il tourne sur une machine de
votre réseau, sans Internet ni carte graphique : les textes restent chez vous.
Les annonces des scènes sont dites par lui sur vos enceintes.

## Ce que vous obtenez

- Une **voix pour Gladys** (Gladys 5.3.0 ou plus récent) : une fois choisie,
  l'action de scène **Parler sur une enceinte** parle avec MaryTTS sur vos
  enceintes (Sonos, Google Cast, AirPlay…).
- Des voix **françaises, anglaises et allemandes** (MaryTTS n'a pas de voix
  espagnole : voir Limites). Chaque utilisateur entend sa langue, avec la voix
  choisie pour elle.
- **Une voix par langue**, parmi celles installées sur votre serveur (la
  première de la langue par défaut), une **vitesse** et un **effet audio**
  facultatif (robot, chuchotement, stade, chœur, pilote de chasse).
- Des boutons **Tester la voix**, **Afficher les voix** et **Vérifier le
  serveur** dans la configuration.
- Deux déclencheurs de scène : **Serveur MaryTTS indisponible** et **Serveur
  MaryTTS revenu**, par exemple pour être prévenu quand les annonces ne peuvent
  plus être dites.

## Avant de commencer

- Lancez un serveur MaryTTS 5.x sur une machine de votre réseau. Le plus simple
  est l'image Docker de la communauté, qui contient déjà des voix françaises,
  anglaises et allemandes (environ 400 Mo, 500 Mo de mémoire) :
  `docker run -d --restart unless-stopped -p 59125:59125 synesthesiam/marytts:5.2`.
- Ou installez MaryTTS à la main depuis
  [github.com/marytts/marytts](https://github.com/marytts/marytts) (Java), puis
  ajoutez des voix avec son installateur.
- Le serveur écoute sur le port **59125**. Sa page web à `http://<hôte>:59125`
  permet d'essayer les voix.
- Sans lien avec le DFKI ni avec le projet MaryTTS.

## Configuration

1. Installez l'intégration, puis ouvrez son onglet **Configuration**.
2. **Adresse du serveur** : l'adresse de votre serveur MaryTTS, par exemple
   `http://<hôte>:59125`. Un simple `hôte:port` est complété par `http://`.
3. **Voix pour le français / l'anglais / l'allemand / l'espagnol**
   (facultatif) : le nom d'une voix installée sur le serveur, par exemple
   `upmc-pierre-hsmm`, `cmu-slt-hsmm` ou `dfki-pavoque-neutral-hsmm`. Vide : la
   première voix du serveur dans cette langue.
4. **Vitesse** (beaucoup plus lente à beaucoup plus rapide) et **Effet audio**
   (aucun par défaut).
5. Enregistrez, puis appuyez sur **Afficher les voix** pour voir les voix du
   serveur, **Vérifier le serveur** pour voir sa version, et **Tester la voix**
   pour vérifier qu'un clip revient (secondes de son et temps mis ; le bouton ne
   le joue pas).
6. Ouvrez **Intégrations → Intelligence artificielle** et choisissez MaryTTS
   dans la carte **Voix**.

## Utilisation dans les scènes

Ajoutez une action **Parler sur une enceinte** à une scène, choisissez une
enceinte et tapez le texte. Gladys demande le clip à cette intégration, puis le
sert à l'enceinte sur votre réseau local.

Les déclencheurs **Serveur MaryTTS indisponible** (le serveur ne répond plus)
et **Serveur MaryTTS revenu** lancent une scène, par exemple pour vous envoyer
un message. Le serveur est vérifié toutes les 5 minutes.

L'assistant vocal de Gladys reste en texte avec une intégration de voix : sa
page tourne en HTTPS, et le clip est servi sur le réseau local en HTTP, ce que
le navigateur bloque. C'est une limite de Gladys, la même pour toutes les
intégrations de voix.

## Limites

- **Pas de voix espagnole** dans MaryTTS : une annonce en espagnol échoue, sauf
  si vous choisissez une voix quelconque dans **Voix pour l'espagnol** (elle lit
  alors l'espagnol avec son propre accent).
- Les voix de MaryTTS sont claires mais synthétiques, plus anciennes que les
  voix neuronales.
- **Gladys attend 30 secondes** le clip. MaryTTS est rapide : mesuré, 0,3 s pour
  une phrase, 7 à 15 s pour les 2 000 caractères que Gladys autorise.
- Les clips sont en WAV (16 ou 48 kHz selon la voix). Gladys refuse les clips
  de plus de 5 Mo : un clip plus long est rééchantillonné plus bas.
- Un clip déjà fait (même texte, voix, vitesse et effet) est gardé en mémoire
  (les 16 derniers), et une annonce sur plusieurs enceintes ne sollicite le
  serveur qu'une fois.
- La vitesse passe par SSML ; l'effet est appliqué par MaryTTS à tout le clip.

## Dépannage

- La **Supervision** indique si le serveur répond, sa version et son nombre de
  voix.
- Une annonce ratée est écrite dans les **journaux** de l'intégration, avec la
  raison donnée par le serveur (voix non installée, pas de réponse à temps…). Le
  texte dit n'est jamais écrit.
- « Injoignable » : vérifiez l'adresse et le port (59125 par défaut), et que le
  port du conteneur est bien publié.
- « Pas installée » : le nom de la voix a une faute, ou la voix a été retirée du
  serveur. **Afficher les voix** donne les noms exacts.
- Plus de détails en debug : passez le niveau de journal de l'intégration en
  debug.
