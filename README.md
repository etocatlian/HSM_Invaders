# HSM Invaders

A browser arcade shooter set in a data centre. You are a u.trust rack appliance firing blue diamonds. The invaders are a mix of nShield and Luna appliances. nShields throw smart cards, and Lunas drop keys aimed at you. A Marvell PCIe card drops by now and then.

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

On iPhones the game plays sound even in Silent mode, so use the sound button to mute it.

## Desktop and phone

The game picks its layout from the device. Desktops play on a wide field with six or seven units per row. Phones play upright on a field shaped to the screen, with two larger units per row and all the buttons under the thumb. Enemies also shoot less there, because a narrow field leaves less room to dodge. Tablets follow the way they are held. Add `#phone` or `#desktop` to the address to preview either layout.

## How it plays

- You have 31 cHSMs. A smart card, a key, a diving unit or a formation reaching the floor costs one. The three diamonds in the top bar stand for 11, 10 and 10 of them, and drain from right to left. The last one turns red and pulses.
- A unit's screen shows how many hits it has left: pale green is one, amber two and red three. Shooting a unit while it dives scores double.
- Destroying units charges Zeroize, which clears every projectile and damages everything on screen.
- The Utimaco Marketing Distortion Field is a force field you turn on and off. It destroys every projectile and diving unit that touches it. Full power lasts 8 seconds, and it recharges in 18 seconds while off.
- Pickups: Multi-tenant (triple shot), High TPS (rapid fire) and PQC shield (absorbs one hit).
- From time to time a Marvell PCIe card glides past above the fleet, from right to left, dropping chips. Shooting it down pays 10 times the points of the most valuable unit in the wave. It takes about 7 seconds to cross on any screen.
- Every fifth wave is a full rack. Its units go dark as you damage it, and beating it restores a cHSM.

After each wave a smiling u.trust fades in and congratulates you in a robot voice, with 24 different messages.

## Difficulty

Pick Easy, Medium or Hard by its smiley on the title screen. The level sets how fast the enemies move, how often they shoot and dive, and how soon tougher units appear. Your level and the best score for each one are kept in your browser's local storage.

## Files

- `index.html`: page, score bar and menus
- `style.css`: page styles
- `voice.js`: the congratulation messages and their voice clips, made with [eSpeak NG](https://github.com/espeak-ng/espeak-ng)
- `game.js`: simulation, drawing, sound and input. The difficulty levels are in `LEVELS` near the top.

## Notice

Unofficial fan game with original artwork. It is not affiliated with or endorsed by Utimaco, Entrust, Thales or Marvell. Product names are trademarks of their owners.
