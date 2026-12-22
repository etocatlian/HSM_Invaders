# HSM Invaders

A browser arcade shooter set in a data centre. You are a u.trust rack appliance firing blue diamonds. The invaders are a mix of nShield and Luna appliances. nShields throw smart cards, and Lunas drop keys aimed at you.

It is plain HTML, CSS and JavaScript with no build step. Open `index.html` in a browser to play.

## Controls

| Action | Keyboard and mouse | Touch |
| --- | --- | --- |
| Move | Arrow keys, A and D, or the mouse | Drag |
| Fire | Hold Space, Up or the mouse button | Automatic while dragging |
| Utimaco Marketing Distortion Field | F | Tap the button |
| Zeroize | Z | Tap the button, or tap with a second finger |
| Pause | P or Esc | Pause button |
| Sound | M | Sound button |

## Desktop and phone

The game picks its layout from the device. Desktops play on a wide field with six or seven units per row. Phones play upright on a field shaped to the screen, with three larger units per row and the power buttons under the thumb. Tablets follow the way they are held. Add `#phone` or `#desktop` to the address to preview either layout.

## How it plays

- You have three tamper seals. A smart card, a key, a diving unit or a formation reaching the floor breaks one.
- A unit's screen shows how many hits it has left: pale green is one, amber two and red three. Shooting a unit while it dives scores double.
- Destroying units charges Zeroize, which clears every projectile and damages everything on screen.
- The Utimaco Marketing Distortion Field is a force field you turn on and off. It destroys every projectile and diving unit that touches it. Full power lasts 8 seconds, and it recharges in 18 seconds while off.
- Pickups: Multi-tenant (triple shot), High TPS (rapid fire) and PQC shield (absorbs one hit).
- Every fifth wave is a full rack. Its units go dark as you damage it, and beating it restores a seal.

The best score is kept in your browser's local storage.

## Files

- `index.html`: page, score bar and menus
- `style.css`: page styles
- `game.js`: simulation, drawing, sound and input. Difficulty settings are near the top and in `startWave` and `moveGroup`.

## Notice

Unofficial fan game with original artwork. It is not affiliated with or endorsed by Utimaco, Entrust or Thales. Product names are trademarks of their owners.
