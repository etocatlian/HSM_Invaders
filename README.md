# HSM Invaders

A browser arcade shooter set in a data centre. You are a u.trust rack appliance firing blue diamonds. The invaders are a mix of nShield and Luna appliances. nShields throw smart cards, and Lunas drop keys aimed at you, half as often. A Marvell PCIe card glides past in every regular wave.

It is plain HTML, CSS and JavaScript with no build step. Open `index.html` in a browser to play. **How to play** on the start page has two pages: moving, the invaders and their projectiles, with the size of the chip blasts on each level, then the bonuses and your two powers. A press turns the page, and the next one returns to the start page.

## Controls

| Action | Keyboard and mouse | Touch |
| --- | --- | --- |
| Move | Arrow keys, A and D, or the mouse | Drag |
| Fire | Hold Space, Up or the mouse button | Automatic while dragging |
| Utimaco Marketing Distortion Field | F | Tap the button |
| Zeroize | Z | Tap the button, or tap with a second finger |
| Pause | P or Esc | Pause button |
| Sound effects and voice on or off | M | Speaker button |
| Music during the game on or off | N | Note button |
| Home | H | Home button |

Home pauses the game and opens the start page, where Resume continues it and New Game starts over.

On iPhones the game plays sound even in Silent mode, so use the speaker and note buttons to mute it.

## Desktop and phone

The game picks its layout from the device. Desktops play on a wide field with six or seven units per row. Phones play upright on a field shaped to the screen, with two larger units per row and all the buttons under the thumb. Enemies also shoot less there, because a narrow field leaves less room to dodge. Tablets follow the way they are held. Add `#phone` or `#desktop` to the address to preview either layout.

## How it plays

- You have 31 cHSMs. A smart card, a key, a diving unit or a formation reaching the floor costs one to three, depending on the level. The three diamonds in the top bar stand for 11, 10 and 10 of them, and drain from right to left. The last one turns red and pulses.
- An nShield takes 1 hit and pays 50 points. A Luna takes 2 hits and pays 100. Shooting a unit while it dives scores double.
- Destroying units charges Zeroize, which clears every projectile, destroys every unit on screen and damages a full rack.
- The Utimaco Marketing Distortion Field is a force field you turn on and off. It destroys every projectile and diving unit that touches it. Full power lasts 8 seconds, and it recharges in 18 seconds while off.
- Bonuses, each in its own color: Multi-tenant (triple shot), 5K TPS (rapid fire), 40K TPS (fires nonstop for 5 seconds), FIPS (for 5 seconds a blue laser destroys everything it touches, projectiles too), SDK (for 10 seconds every bonus flies straight to you), Compact (the u.trust is half as wide for 10 seconds, so it is harder to hit), Simulator (flares rise, draw in every key on screen and destroy it), PQC shield (absorbs one hit) and Upgrade cHSMs (gives back up to 3 lost ones, never above 31). The name of a bonus flashes in a pill of its color when you catch it.
- In every wave but the full racks, a Marvell PCIe card glides past above the fleet, from right to left, dropping chips. It first comes at a random moment between a third of the fleet gone and the last unit. Its chips flash and blow up somewhere in the lower half of the field. The blast reaches 1, 2 or 3 chip sizes on phones and 2, 3 or 4 on larger screens, for Easy, Medium and Hard, and costs as much as any other hit. The card takes 3 hits and pays 1,000 points. It takes about 7 seconds to cross on any screen, and comes back until you shoot it down. The wave doesn't end before that. It bursts into many small pieces when it goes.
- Every fifth wave is a full rack. You shoot its nShields and Lunas out one by one, and emptying it restores a cHSM. Then five u.trust HSMs fly in and fill the rack one at a time, and the game counts the racks you have replaced.

The nShields, Lunas and the Marvell card keep an eye on you: their eyes and eyebrows turn to where you are.

If you turn it on, a talking u.trust fades in after each wave and congratulates you, with 17 different messages and six animations. Enter your name on the start page and it appears in the speech bubble. The name stays in your browser's local storage. Two icon buttons beside the name turn the u.trust and its voice on (blue) or off (white). Both start off. Without the u.trust there is no voice either.

During the game, on How to play and on the high score screen the music is Wagner's Ride of the Valkyries (1856), in our own arrangement for an 8-bit orchestra. It follows the opening of the piece, lasts 2:22 and then starts again. On the start page the chase has its own music: an 8-bit arrangement of the galloping finale of Rossini's William Tell Overture (1829), with one section for each run and a full stop in between. The music icon on the start page turns the music on or off. During the game the note button does the same for the game only. Both start off, and the choices are remembered. Three older original themes, Foundry, Neon Relay and Midnight Keys, are still in the code but can't be chosen. The speaker button turns only the sound effects and the voice on or off. Browsers start music only after the first tap, click or key press.

A game ends with the ten highest scores on your device, each with its name, date and the number of racks replaced. The name from the start page is filled in, and pressing it in your new entry edits it. **High scores** on the start page opens the same list. Below it, the nShield, the Luna and the Marvell take turns chasing the u.trust across the screen, until it turns around and chases all three, who look scared. Press anywhere to close it. The list stays in your browser's local storage.

## Difficulty

Pick Easy, Medium or Hard by its smiley on the title screen. The level sets how fast the enemies move and how often they shoot and dive. On Medium and Hard they also aim, and start attacking while they fly in. A hit costs one cHSM on Easy, two on Medium and three on Hard. Your level and the best score for each one are kept in your browser's local storage.

## Files

- `index.html`: page, score bar and menus
- `style.css`: page styles
- `gallop.js`: the William Tell gallop for the chase on the start page. Its length sets the length of each run
- `valkyries.js`: the Ride of the Valkyries as one clip, made by `tools/valkyries.py`, which holds the score and the 8-bit orchestra (needs Python with numpy and scipy, and ffmpeg)
- `ride.js`: plays that clip, and loads it only once music is on
- `music.js`: Midnight Keys (no longer offered), written as notes, the small synthesiser that plays it, and the player for all themes
- `neon.js`: Neon Relay and its synthesiser
- `foundry.js`: Foundry, its drum recordings worked out in code, and its synthesiser
- `voice.js`: the congratulation messages and their voice clips, made with the open [Kokoro](https://github.com/hexgrad/kokoro) voice model
- `game.js`: simulation, drawing, sound and input. The difficulty levels are in `LEVELS` near the top.

## Notice

Unofficial fan game with original artwork. It is not affiliated with or endorsed by Utimaco, Entrust, Thales or Marvell. Product names are trademarks of their owners.
