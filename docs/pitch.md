# Pitch script (revised 2026-11-16 for the Arcade pivot)

Tagline (D-74): **We resurrected the Game Boy.**

The demo has three moments (D-72, D-73): a wish becomes a game, a selfie becomes the hero, and a QR code puts the cartridge on a friend's phone. The Link Cable battle from the first script is deferred (`docs/deferred.md`), so nothing below mentions it. Items marked [CHECK] need a real build before recording.

### Hook & Intro
[Visual: You talking to camera. In the corner of the screen, a clean 3D render of an original 1989 Game Boy floats and slowly rotates. Show some vintage nostalgic images of handhelds and cartridges.]
In 1989 the coolest thing to own was a Game Boy.

Technology at the time was so fun and simple, sometimes we wish to go back in time to relive those days.
You collected those plastic cartridges, each one a tiny world you could hold and trade with a friend. 
35 years later, gaming is still huge and modern games look incredible, but we've lost that simplicity, that tactile joy of living in tiny worlds and sharing them.

Today games are 100-gigabyte downloads and long static missions. Everyone plays the same thing. I wish there was something I could put my own taste into, something I can own.

### The Reveal
[Visual: Cut to your phone held in your hand (portrait). Open RetroGenie. The app has a retro handheld frame, and the shelf holds a few animated cartridge labels: 'Haunted Forest', 'Crypt Crawler', 'Falling Pumpkins', 'Cat Pizza Race'.]
So I built RetroGenie. We resurrected the Game Boy.

It's an installable pocket studio in your mobile browser. It has a shelf of playable retro games, and here's the cool part: you can make a brand new game from scratch just by telling an AI genie what you want.

### The Wish
[Visual: Tap 'Make a game'. The genie lamp appears. Hold the mic button.]
(Spoken naturally to the phone)
"Hey Genie, make me a game where two cats race to eat pizza, first to ten wins!"

[Visual: A cute 8-bit genie animation for a few seconds. A cartridge slides in. The game boots on the 160×144 screen: your cat, a rival cat chasing the pizza, a score for each. The genie says: "Only one cat is yours, so your rival is a ghost cat who steals the pizza!" Play for 10 seconds with the on-screen buttons. [CHECK: end-to-end time from wish to playable, and what the genie really says.]]

While the genie works, here's the architectural secret: the AI never writes code.

In RetroGenie a game is a structured data recipe. The genie builds the recipe from blocks our virtual console understands, and every change is validated and all-or-nothing. That means it is impossible for the genie to hallucinate broken code or crash your game. If a wish is out of reach, it builds the nearest game it can and tells you what it changed.

[Visual: Quick second wish: "Make it a Halloween flappy ghost that can dash through walls." The game reboots as a flappy ghost game. [CHECK: this wish must work in the build before it goes in the video.]]

### The Camera
[Visual: Tap the camera icon.]
Now my favorite part: resurrecting the Game Boy Camera. I wish I was actually in the game. Watch this.

I tap the camera and snap a selfie right here...

[Visual: The camera snaps your face. The dithering algorithm turns the photo into a 4-shade, 16×16 pixel sprite. [CHECK: the claimed speed. Measure it; the first script said "under 50 ms".]]

...and boom. My face is the hero, in living pixel art.

### The Cartridge
[Visual: Tap 'Save'. A cartridge label is generated with a QR code. A second phone enters the frame.]
Now let's share it. I hit Save, which packs the whole game into a tiny cartridge of at most 64 kilobytes. The QR code on the label holds a short link to it. My friend scans it with their camera...

[Visual: The second phone loads the game instantly in the browser and starts playing my cat game with my face on it. Tap 'Remix' on the second phone: the wish screen opens with the game ready to change. The friend says "make the pizza fall from the sky" and the game changes. The label shows "Remixed from ...".]

...and they're playing it right away. They can remix it with their own wish, and the cartridge remembers where it came from.

### The Kiro Engineering Flex & Outro
[Visual: Cut to your monitor showing Kiro IDE: specs open, the terminal running fast-check tests, and the MCP tool output. Show the Arcade pivot in the build log: the spec rewrite from four engines to one. [CHECK: use real numbers from BUILD_LOG.]]

"We built this entire system using Kiro's deepest capabilities:

Spec-Driven Development: requirements, design, and task lists for every package, written test-first, with property-based tests from fast-check to prove our fixed-point math, the validator, and the edit path are indestructible. [CHECK: final property count.] When the product direction was wrong, we rewrote the spec and archived the old one instead of patching code.
Custom MCP Server: we built retrogenie-mcp so Kiro can headless-boot cartridges in Node and inspect rendered pixel art frames before committing code. [CHECK: only if the server is built.]
Dual-Use Steering: our console spec steering doc doubles as the runtime system prompt for the in-app genie."

### Conclusion
I can't wait to see what you wish for. Thanks!
