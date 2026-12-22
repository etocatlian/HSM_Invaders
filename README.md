# HSM Invaders

A browser arcade shooter set in a data centre. You are a u.trust rack appliance firing blue diamonds. The invaders are nShield appliances, and they throw smart cards back.

It is plain HTML, CSS and JavaScript with no build step. Open `index.html` in a browser to play.

## Controls

| Action | Keyboard and mouse | Touch |
| --- | --- | --- |
| Move | Arrow keys, A and D, or the mouse | Drag |
| Fire | Hold Space, Up or the mouse button | Automatic while dragging |
| Zeroize | Z | Tap the button, or tap with a second finger |
| Pause | P or Esc | Pause button |
| Sound | M | Sound button |

## How it plays

- You have three tamper seals. A smart card, a diving nShield or a formation reaching the floor breaks one.
- Purple units take one hit, magenta two and orange three. Shooting a unit while it dives scores double.
- Destroying units charges Zeroize, which clears every smart card and damages everything on screen.
- Pickups: Multi-tenant (triple shot), High TPS (rapid fire) and PQC shield (absorbs one hit).
- Every fifth wave is a full rack. Its units go dark as you damage it, and beating it restores a seal.

The best score is kept in your browser's local storage.

## Files

- `index.html`: page, score bar and menus
- `style.css`: page styles
- `game.js`: simulation, drawing, sound and input. Difficulty settings are near the top and in `startWave` and `moveGroup`.

## Notice

Unofficial fan game with original artwork. It is not affiliated with or endorsed by Utimaco or Entrust. Product names are trademarks of their owners.
