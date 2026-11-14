### Hook & Intro
[Visual: You talking to camera. In the corner of the screen, a clean 3D render of an original 1989 Game Boy floats and slowly rotates, show some nostalgic vintage style image of these things to trigger nostalgia]
In 1989 the coolest thing to own was a gameboy.

Technology at the time was so fun and simple, sometimes we wish to go back in time to relive those days.
You sat on the sidewalk with a friend and plugged in a physical Link Cable to battle. You collected those plastic cartridge that loaded the game when we plugged in the gameboy.
35 years later, gaming is still huge, modern games do look incredible, but we’ve lost something, that simplicity, that tactile joy of living and sharing tiny worlds.

Today games became bloated 100-gigabyte downloads, long static missions, everyone plays the same thing, i wish there was something more to it, something i can put my taste into, something i can own.

	
### The Reveal
[Visual: Cut to your phone held in your hand (portrait). Open RetroGenie. The app has a retro Game Boy frame, and the bottom shelf is loaded with animated cartridge labels: 'Flappy Kiro', 'Haunted Forest', 'Coin Collector'. (there are many games showing, that pull the judge on thinking i wonder there will be so many fun games i can play while i watch those other shitty demos)]
So, i built RetroGenie.
It’s an installable pocket studio right in your mobile browser that brings that 1989 handheld retro gaming vibe back. It comes with a shelf of playable retro games, and here’s the cool part: you can customize the games with your own taste, or make your own from scratch, simply by making wish to an AI Genie.


### The Game & The Genie Wish
[Visual: Tap on the 'Flappy Kiro' cartridge. The game boots instantly on the 160×144 green screen. Play it for 5 seconds with on-screen buttons, flapping through a couple of pipes.]

"Let’s jump into this flappy game. Super simple, but a little plain. Let's make it fit Kiroween. I just hold down the mic button:

(Spoken naturally to the phone)
'Hey Genie, make this haunted! Turn my character into a ghost, make the pipes look like creepy gothic towers, and give me a ghost-dash ability to pass through walls.'

[Visual: A cute 8-bit Genie animation appears on screen for 2 seconds. The game reboots seamlessly with the new gothic towers, purple-tinted graveyard palette, and ghost sprite.]

While the Genie works, here’s the architectural secret: the AI never writes code.

In RetroGenie, games are structured data recipes. The Genie only emits validated patch operations that our virtual console understands. That means it is mathematically impossible for the Genie to hallucinate broken code or crash your game."

### Transition To A Turn Based Game
and there are many games, even multiplayer games. Let me show you one.
[open some multiplayer game]

### The Game Boy Camera & The Link Cable
[Visual: Tap the Game Boy Camera icon.]

"Now, my favorite part: resurrecting the Game Boy Camera. I wish I was actually in the game. Watch this:

I tap the camera, snap a quick selfie right here...

[Visual: Camera snaps your face. In under 50ms, the dithering algorithm processes your photo into a 4-shade, 16×16 pixel art sprite.]

...and boom! It takes your photo and turns it into living pixel art. Now my face is the player sprite.

[Visual: Tap 'Save Cartridge'. A retro cartridge label generates with a QR code. A second phone enters the frame from the right side of the desk.]

Now let's call a friend. I hit Save, which packages everything into an immutable 64KB cartridge. My friend scans the QR code on their phone...

[Visual: Second phone loads the game instantly in browser. A 'Link Cable Connected!' banner flashes across both screens, and a turn-based duel starts between both phones.]

...and our virtual Link Cable connects over WebSockets. We're now in a turn-based battle together on two real phones. Both run deterministic simulations from the same seed, comparing state hashes so we never desync."

### The Kiro Engineering Flex & Outro

[Visual: Cut to your monitor showing Kiro IDE: specs open, terminal running fast-check tests, and the MCP tool output.]

"We built this entire system using Kiro’s deepest capabilities:

Spec-Driven Development: We defined 23 property-based test suites with Fast-Check in .kiro/specs to prove our fixed-point math and cartridge compression are indestructible.
Custom MCP Server: We built retrogenie-mcp so Kiro could headless-boot cartridges in Node and inspect its own rendered pixel art frames before committing code.
Dual-Use Steering: Our console spec steering doc doubles as the runtime system prompt for the in-app Genie.

### Conclusion
I can't wait to see what you create with it. Thanks!"