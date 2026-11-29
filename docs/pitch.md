# Pitch script (rewritten to match the shipped build)
Tagline (D-74): **We resurrected the Game Boy.**

The demo has four moments: a wish becomes a game, a selfie becomes the hero, a link or QR code puts the cartridge on a friend's phone, and Kiro builds a game on the same console through the Dev Kit. Everything below is in the app. The Link Cable, speech input, a Remix button, and short links are not built (`docs/deferred.md`), so the script never mentions them.

**Verify before recording** (these depend on the live model and a real phone, and nobody has timed them):
- Time from wish to playable game, and what the genie says for the wishes you use.
- That each wish you say on camera builds the game you show. Run it twice. The same wish always gives the same game.
- That the cartridge link you share is short enough for the QR code (at most 1,800 characters). A game with a selfie sprite may be too long, and then the share sheet shows only the link.
- That the second phone opens the link, shows the preview, and plays.

### Hook & Intro
[Visual: You talking to camera. In the corner of the screen, a clean 3D render of an original 1989 Game Boy floats and slowly rotates. Show some vintage nostalgic images of handhelds and cartridges.]
In 1989 the coolest thing to own was a Game Boy.
Technology at the time was so fun and simple, sometimes we wish to go back in time to relive those days.
You collected those plastic cartridges, each one a tiny world you could hold and trade with a friend.
35 years later, gaming is still huge and modern games look incredible, but we've lost that simplicity, that tactile joy of living in tiny worlds and sharing them.
Today games are 100-gigabyte downloads and long static missions. Everyone plays the same thing. I wish there was something I could put my own taste into, something I can own.

### The Reveal
[Visual: Cut to your phone held in your hand (portrait). Open RetroGenie. The app has a retro handheld frame, and the rack shows the six shelf games: Haunted Forest, Crypt Crawler, Pumpkin Patch, Ghost Flap, Graveyard Dash, Candy Muncher.]
So I built RetroGenie. We resurrected the Game Boy.
It's an installable pocket studio in your mobile browser. It has a shelf of playable retro games, and here's the cool part: you can make a brand new game from scratch just by telling an AI genie what you want.

### The Wish
[Visual: Tap the genie lamp. Type the wish, for example "frog catching flies near a swamp".]
(Read the wish aloud as you type it.)
[Visual: The genie works for a few seconds. The game boots on the 160×144 screen: a frog, flies, a swamp palette. The genie says its line. Play for 10 seconds with the on-screen buttons.]
While the genie works, here's the architectural secret: the AI never writes code, and it doesn't even write the game.
In RetroGenie a game is a structured data recipe. The AI only fills in a small form: what kind of game, where, who the hero is. Our code builds the game from that form, picks the art from a library of free pixel sprites, and runs the game headless with scripted button presses to reject one that ends in the first few seconds, before you ever see it. Every change is validated and all-or-nothing. If a wish is out of reach, it builds the nearest game it can and tells you.
[Visual: Quick second wish, such as "make it snowy" or "add double jump". The game changes and keeps its layout. The "Genie-made" badge stays.]

### The Camera
[Visual: Tap the camera icon.]
Now my favorite part: resurrecting the Game Boy Camera. I wish I was actually in the game. Watch this.
I snap a selfie right here...
[Visual: The camera takes the photo. The dither turns it into a four-shade, 16×16 pixel sprite, and the hero in the game becomes your face.]
...and boom. My face is the hero, in living pixel art. The photo never leaves the phone.

### The Cartridge
[Visual: Tap Share. The share sheet shows the link, Copy and Share buttons, and a QR code when the link is short enough. A second phone enters the frame.]
Now let's share it. A cartridge is the whole game packed into at most 64 kilobytes, and it travels inside the link itself. There is no account and no server holding it. My friend scans the QR code with their camera...
[Visual: The second phone opens the link and shows a preview with Play and Save. Tap Play. Then the friend types a wish to change the game.]
...and they're playing it right away. They can change it with their own wish, and save their version to their own shelf.

### The Developer Tier
[Visual: Kiro IDE. The Dev Kit Power is installed. Ask Kiro for a game, for example the moon-drifter prompt. Show scaffold_cartridge, the tests, verify_cartridge passing, then render_preview showing the ship, then the dev server playing it at ?cart=moon-drifter.]
The same console is open to developers. Our Kiro Power gives Kiro eight tools, so it can scaffold a game in TypeScript, verify it runs the same way every time, look at its own rendered frames, and fix what it sees. This game, Moon Drifter, a rotate-and-thrust spaceship the Arcade engine can't express, passed all six checks on the first run. Code cartridges stay on the developer side. They never travel in a link or ship in the phone app.

### The Kiro Engineering Flex & Outro
[Visual: Cut to your monitor showing Kiro IDE: specs open, the terminal running fast-check tests, and the MCP tool output. Show the genie redesign in the build log.]
"We built this entire system using Kiro's deepest capabilities:
Spec-Driven Development: seven specs with requirements, design, and test-first tasks, and property-based tests from fast-check. One of them caught the same engine bug twice, a spawn and a teleport that ended outside the level. When the model wrote whole games, six of six test wishes failed. We measured that, rewrote the design so the model only fills a form, and archived the old one instead of patching it.
Custom agents and workflows: a test writer, an implementer, and a clarifier run every task in a tests-first pipeline.
Custom MCP Server and a Power: retrogenie-mcp lets Kiro boot cartridges headless and look at the pixels before it commits, and the Dev Kit Power packages that for other developers.
Dual-Use Steering: our console spec doubles as the genie's system prompt."

### Conclusion
I can't wait to see what you wish for. Thanks!
