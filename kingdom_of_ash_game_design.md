# KINGDOM OF ASH
## Game Design & Implementation Specification for Claude Code

**Document version:** 1.0  
**Project type:** Browser-based multiplayer game  
**Genre:** 2D vertical survival platformer  
**Theme:** Dark fantasy / ruined pixel kingdom  
**Players:** 2–6  
**Primary platform:** Desktop web browsers  
**Rendering:** Phaser 3  
**Application UI:** React + Vite  
**Language:** TypeScript  
**Networking:** PeerJS / WebRTC  
**Deployment target:** GitHub Pages

---

# 1. Instructions for Claude Code

You are implementing **Kingdom of Ash**, a browser-based 2D multiplayer survival platformer.

Treat this document as the product and technical specification. Follow these rules:

1. Inspect the existing repository before making changes. Preserve working code and conventions where possible.
2. If the repository is empty, initialize the project using the stack in this document.
3. Implement the game incrementally. Do not attempt to build every feature in one pass.
4. Prioritize a playable single-player prototype before implementing multiplayer.
5. Keep gameplay logic, rendering, UI, and networking separated.
6. Use TypeScript types for game entities, state, and network messages. Avoid `any` unless there is a clear reason.
7. Keep gameplay parameters in configuration files rather than scattering magic numbers throughout the code.
8. Do not use copyrighted game sprites, music, or sound effects. Use original, generated, or properly licensed assets. Temporary placeholder art is acceptable during prototyping.
9. Do not claim a feature is complete until it has been implemented and tested.
10. After each phase, run the available checks, fix errors, and summarize files changed and remaining work.

## Required implementation workflow

Before coding:

- Inspect the repository structure and package scripts.
- Identify the current framework, dependencies, and deployment setup.
- Propose a short implementation plan.
- Do not overwrite or remove existing project files without understanding their purpose.

During implementation:

- Work in small, testable increments.
- Keep the app runnable after each meaningful change.
- Add tests for deterministic or important gameplay logic where practical.
- Use clear TODO comments only for intentionally deferred work.

At completion of each phase, report:
- What was implemented.
- Important files created or changed.
- Commands executed and their results.
- Known limitations.
- The recommended next task.

---

# 2. Game Overview

## 2.1 High concept

The ancient kingdom has fallen. An infernal force is consuming the ruins from below, filling the world with rising lava.

Two to six adventurers are trapped inside the ruined kingdom. They must climb across scattered platforms, avoid dangerous terrain, collect temporary abilities, and outlast their opponents.

**The last player alive wins.**

The intended experience combines:

- Responsive 2D platforming.
- Rising-lava survival pressure.
- Procedurally generated platform routes.
- Temporary platform hazards.
- Competitive power-ups and sabotage.
- Short, replayable multiplayer matches.

## 2.2 Core match rules

- A match supports 2–6 players, including the host.
- All players spawn on the same starting ground.
- Lava rises continuously from below.
- Players move horizontally and jump between platforms.
- Platform types introduce different movement challenges.
- Power-ups can help the player or disrupt opponents.
- Touching lava eliminates a player.
- The last living player wins.
- If no normal winner can be determined, the host resolves the match as a draw or disconnect outcome according to the match rules.

## 2.3 Target match duration

Target a typical match duration of **3–6 minutes**.

This is a balancing target, not a hard time limit. Tune lava speed and platform spacing through playtesting.

## 2.4 Design pillars

### Skill first
Movement, jump timing, momentum control, and route selection should matter.

### Chaos with fairness
Random platforms and power-ups create variety, but procedural generation must avoid impossible routes.

### Readable danger
Players should understand why they were eliminated. Important hazards need clear visual and audio warnings.

### Fast rematches
A match should move quickly from lobby to gameplay to results, with minimal friction when starting another round.

---

# 3. Visual and Audio Direction

## 3.1 Art direction

**Dark fantasy pixel art**, set in a ruined medieval kingdom.

Visual motifs:

- Broken castle walls.
- Ancient stone platforms.
- Gothic arches and towers.
- Abandoned bridges.
- Underground caverns.
- Glowing cracks in the ground.
- Ash, smoke, and floating embers.
- Orange-red lava.
- Cursed artifacts and magical effects.

The world should feel dark and atmospheric, but gameplay objects must remain easy to distinguish.

## 3.2 Suggested palette

| Purpose | Hex |
|---|---|
| Midnight background | `#15151C` |
| Charcoal stone | `#292833` |
| Ash / muted stone | `#51404A` |
| Blood red | `#8B3940` |
| Ember orange | `#D65A32` |
| Lava highlight | `#F4A34B` |
| Ice platform | `#79BDE0` |
| Arcane power-up | `#B58AFF` |
| UI text | `#E8E2DA` |

Use the palette as a starting point. Ensure sufficient contrast between players, platforms, hazards, and background decoration.

## 3.3 Character direction

Initial cosmetic roster:

- Fallen Knight
- Dark Mage
- Hollow Warrior
- Rogue
- Cursed Paladin
- Ashen Hunter

All characters must have identical gameplay statistics in the MVP.

Required animation states:

- Idle
- Run
- Jump
- Fall
- Land
- Eliminate

Use consistent sprite dimensions and anchor points. If final sprite sheets are not yet available, create clear placeholder sprites with distinct player colors.

## 3.4 Environment and effects

Required visual elements:

- Parallax dark kingdom background.
- Stone platform sprites.
- Lava surface animation.
- Ember particles.
- Platform crack and collapse effects.
- Power-up glow and pickup effects.
- Player hit / elimination effects.
- Subtle camera shake for selected events.

Do not let decorative effects obscure platform collision boundaries or player silhouettes.

## 3.5 Audio direction

Use original or properly licensed audio only.

Suggested sound categories:

- Jump and landing.
- Ice sliding.
- Platform cracking.
- Platform collapse.
- Power-up pickup.
- Power-up activation.
- Lava warning.
- Player elimination.
- Match countdown.
- Victory and defeat.

Background music should be dark, atmospheric, and unobtrusive. Provide independent music and SFX volume controls.

---

# 4. Camera and World Layout

## 4.1 Perspective

Use a **2D side-view vertical platformer**.

The player moves horizontally and jumps vertically. The level extends upward, with platforms distributed across the playable width.

This is not a top-down game and should not use 3D perspective.

## 4.2 Initial world dimensions

Use configurable values. Suggested starting values:

| Parameter | Initial value |
|---|---:|
| World width | 1800 px |
| Reference viewport | 1280 × 720 px |
| Starting ground width | 1800 px |
| Platform width | 110–180 px |
| Platform height | 24–36 px |
| Vertical layer spacing | 110–170 px |

These are prototype values. Adjust them after testing jump reachability and camera behavior.

The world should be wider than the viewport where appropriate, but players must not be able to escape the playable area.

## 4.3 Vertical scrolling camera

The camera follows the **highest living player**.

Requirements:

- Smooth vertical follow.
- Horizontal camera bounds.
- A configurable vertical dead zone.
- The camera should not aggressively follow players falling downward.
- The camera should move upward as the leading player climbs.
- Lava should remain meaningfully visible near the lower part of the viewport.
- Camera behavior must be deterministic enough that all clients understand the same world coordinates, while each client renders its own camera locally.

The host should publish the authoritative world state and the highest living player's position. Clients may calculate camera interpolation locally.

### Camera target

Use the highest living player as the primary target. Apply a configurable vertical offset so the player is not pinned to the top edge of the screen.

Use frame-rate-independent smoothing, for example:

`alpha = 1 - exp(-smoothing * deltaSeconds)`

`cameraY = lerp(cameraY, targetY, alpha)`

Do not use a fixed per-frame interpolation factor that behaves differently at different frame rates.

## 4.4 Off-screen players

Because the camera follows the highest player, other players may move outside the visible viewport.

For MVP:

- Show small directional indicators for living players outside the viewport.
- Indicate whether they are above or below the visible area.
- Do not eliminate a player merely because they are off-screen.
- Elimination is determined by authoritative lava collision or another explicitly defined game rule.

---

# 5. Player Movement and Physics

## 5.1 Controls

Desktop keyboard controls:

| Input | Action |
|---|---|
| `A` | Move left |
| `D` | Move right |
| `Space` | Jump |
| `E` | Activate held power-up |
| `Esc` | Open pause/settings overlay (local UI only; must not pause the shared match) |

`W` and `S` are not required for normal movement in the initial side-view MVP. They may be reserved for future interactions.

Prevent browser scrolling when Space is used during gameplay.

## 5.2 Initial physics configuration

Store these values in a central configuration file.

| Parameter | Initial value |
|---|---:|
| Horizontal max speed | 230 px/s |
| Ground acceleration | 1800 px/s² |
| Air acceleration | 1000 px/s² |
| Jump velocity | -520 px/s |
| Gravity | 1100 px/s² |
| Maximum fall speed | 750 px/s |
| Coyote time | 100 ms |
| Jump buffer | 120 ms |
| Normal horizontal friction | Configurable |
| Ice horizontal friction | Lower than normal |

These are initial tuning values, not final balance values.

## 5.3 Movement requirements

Implement:

- Acceleration-based horizontal movement.
- Ground and air control.
- Jump input.
- Variable jump height, if supported cleanly by the chosen physics implementation.
- Coyote time.
- Jump buffering.
- Landing detection.
- Maximum fall speed.
- World boundary handling.

The player should feel responsive. Avoid instant horizontal velocity changes unless required for a specific ability.

## 5.4 Jump behavior

- A normal player has one jump.
- Jump count resets after landing on a valid platform.
- Double Jump grants one additional airborne jump.
- A jump should not trigger repeatedly while Space is held unless the chosen input design explicitly supports variable jump height.
- The host validates jump availability and jump timing.

## 5.5 Physics engine

Use Phaser Arcade Physics for the initial MVP.

Keep collision handling and gameplay rules behind clear systems so that the physics implementation can be changed later if necessary.

Do not add a second physics engine unless a demonstrated requirement cannot be handled by Arcade Physics.

---

# 6. Platform System

## 6.1 Platform generation model

Generate the level in vertical layers.

Each layer contains one or more platforms distributed across the horizontal world.

The generator must use **constrained procedural generation**, not unrestricted random placement.

The generator must validate that at least one viable route exists from the previous reachable layer to the next layer using normal movement physics.

Use a seeded pseudo-random number generator. The match seed is generated by the host and shared with all clients.

## 6.2 Platform types

### A. Normal Platform

- Stable stone platform.
- Standard collision.
- No special behavior.
- Most common platform type.

### B. Ice Platform

- Slippery surface.
- Reduced horizontal friction.
- Player retains more horizontal momentum.
- Requires careful movement control.

### C. Crumbling Platform

- Begins cracking when a player lands on it.
- Plays a visible warning animation.
- Collapses after approximately 1.5 seconds.
- Becomes non-collidable after collapse.
- Collapse state is authoritative and synchronized.

### D. Phase Platform

- Alternates between active and inactive states.
- Collision exists only while active.
- Shows a visual warning before becoming inactive.
- Uses host-authoritative timing.
- Clients receive or derive synchronized phase timing.

### E. Bouncy Platform

- Launches the player upward with increased vertical velocity.
- Provides a clear visual and audio cue.
- Must not create an unintended infinite safe loop.

### F. Falling Platform

- Starts falling after a player lands on it.
- Has a short activation delay.
- Becomes dangerous if the player remains on it.
- Its movement and destruction are synchronized.

## 6.3 Initial platform distribution

Suggested starting distribution:

| Platform | Probability |
|---|---:|
| Normal | 50% |
| Ice | 12% |
| Crumbling | 15% |
| Phase | 10% |
| Bouncy | 8% |
| Falling | 5% |

Probabilities must be configurable and may change by match progression.

Normal platforms should remain dominant. The game must not feel like success depends entirely on random platform types.

## 6.4 Generation fairness rules

- Always provide at least one reachable route upward.
- Validate horizontal and vertical gaps against normal jump physics.
- Avoid placing all safe routes on one extreme side of the arena.
- Avoid making every nearby platform disappear simultaneously.
- Do not generate a required route that depends on a power-up.
- Do not generate platforms below the current lava surface.
- Ensure platform collision geometry matches its visible geometry closely.
- Keep a configurable number of layers generated ahead of the leading player.
- Remove or recycle old platforms that are far below the active play area.

## 6.5 Reachability validation

Implement a `ReachabilityValidator`.

It should evaluate whether a player with normal movement can move from a reachable platform to at least one platform in the next layer.

Use the actual configured movement parameters or a simplified jump-reachability model based on those parameters.

The generator should retry a bounded number of times when a layer is invalid. If retries fail, use a safe fallback layout.

Do not allow an unbounded generation loop.

---

# 7. Rising Lava System

## 7.1 Core behavior

Lava starts beneath the starting ground and rises continuously.

Any living player who intersects the authoritative lava hitbox is eliminated.

The host owns lava position and velocity.

## 7.2 Initial speed progression

Suggested initial configuration:

| Match time | Lava speed |
|---|---:|
| 0–30 seconds | 25 px/s |
| 30–60 seconds | 35 px/s |
| 60–90 seconds | 45 px/s |
| 90–120 seconds | 60 px/s |
| 120+ seconds | 75 px/s |

Tune these values based on average match duration and platform spacing.

## 7.3 Lava visuals

- Animated surface.
- Orange-red glow.
- Floating ember particles.
- Subtle heat shimmer, if performant.
- Warning sound when lava is close to a player.
- Optional camera shake at major acceleration milestones.

## 7.4 Elimination

- Host checks player collision against the lava hitbox.
- On intersection, host changes the player's state to eliminated.
- Host broadcasts `PLAYER_ELIMINATED`.
- Clients play the elimination animation and update the alive-player count.
- Eliminated players enter spectator mode.

Do not rely on client-side collision to decide elimination.

---

# 8. Power-up System

## 8.1 General rules

Power-ups spawn on reachable platforms.

For the initial MVP:

- A player can carry one power-up at a time.
- A pickup is collected by touching its pickup area.
- The host validates collection.
- The host validates activation and effects.
- Power-up effects have clear duration and visual feedback.
- A power-up must not guarantee an elimination by itself.

## 8.2 Mobility power-ups

### Double Jump
Grants one additional airborne jump. Resets when the player lands.

### Speed Boost
Temporarily increases horizontal movement speed.

### Grappling Hook
Pulls the player toward a valid platform above. Defer this from the first MVP if reliable targeting and synchronization are not ready.

### Emergency Jump
Applies an immediate upward impulse. It should have a clear activation animation and server-side validation.

## 8.3 Offensive power-ups

### Squid Ink
Applies a dark ink overlay to opponents' screens for approximately 3 seconds.

Important:
- This is a client-side visual effect triggered by a host-authorized event.
- It must not obscure the entire screen.
- It must not hide essential UI such as lava warnings or elimination indicators.
- Define a clear target rule, such as all living opponents or opponents within a range.

### Shockwave
Applies an outward impulse to nearby opponents.

The host calculates targets and resulting impulses.

### Banana Trap
Places a temporary slippery trap on a valid platform.

Defer if platform placement synchronization is not stable.

### Gravity Pull
Pulls nearby opponents toward the user.

Defer until the base knockback and movement synchronization are reliable.

## 8.4 Defensive power-ups

### Shield
Blocks one eligible offensive effect.

### Invisibility
Temporarily hides or fades the player for opponents. It must not make collision or player location ambiguous to the local player.

### Lava Freeze
Temporarily reduces lava speed for all players. This affects the shared match and must be host-authoritative.

## 8.5 MVP power-up priority

Implement in this order:

1. Double Jump
2. Speed Boost
3. Squid Ink
4. Shockwave
5. Shield

Defer the other power-ups until the core multiplayer loop is stable.

---

# 9. Match Flow and UI

## 9.1 Main menu

Provide:

- Play
- How to Play
- Settings
- Credits

Use a dark gothic visual style, readable typography, clear button states, and subtle atmospheric effects.

## 9.2 Lobby

Host actions:

- Create room.
- View and copy room code.
- Start match when at least two players are ready.
- View connected players.
- Handle disconnected players.

Client actions:

- Join room using room code.
- Select cosmetic character.
- Ready / Unready.
- Leave room.

Show up to six player slots.

The host counts as one of the six players.

## 9.3 In-game HUD

Display:

- Survival timer.
- Number of living players.
- Current held power-up.
- Lava proximity warning.
- Direction indicators for off-screen players.
- Elimination feed or brief notifications.

Keep HUD compact so it does not obscure the play area.

## 9.4 Results screen

Display:

- Winner.
- Match duration.
- Final placement for each player.
- Eliminations.
- Platforms climbed, if tracked reliably.
- Power-ups collected, if tracked reliably.

Buttons:

- Rematch.
- Return to Lobby.

## 9.5 Spectator mode

After elimination:

- Disable movement input.
- Allow the eliminated player to observe the match.
- Provide a simple way to switch between living players.
- Keep the player informed of the current number of survivors.

Spectator mode is part of the match flow, but can be implemented after basic elimination and winner detection.

---

# 10. Multiplayer and Networking Architecture

## 10.1 Network topology

Use a host-star topology with WebRTC data channels.

- One player creates the room and becomes host.
- Other players join the host.
- Maximum room capacity is six, including the host.
- The host is authoritative for shared gameplay state.
- PeerJS may be used to simplify peer connection and signaling.

A signaling service is required to establish connections. STUN may assist direct connectivity. TURN relay support should be considered for networks where direct P2P connections fail.

Do not claim that STUN alone guarantees connectivity.

## 10.2 Host responsibilities

The host is authoritative for:

- Match status and timer.
- Player inputs after validation.
- Player positions and velocities.
- Platform generation and state changes.
- Lava position and collision.
- Power-up spawning and collection.
- Power-up effects.
- Player elimination.
- Alive-player count.
- Winner detection.
- Rematch state.

## 10.3 Client responsibilities

Clients handle:

- Local input capture.
- Local rendering.
- Character animation.
- Camera rendering.
- Sound effects.
- HUD and menus.
- Local prediction where appropriate.
- Remote player interpolation.
- Visual-only effects such as Squid Ink overlays.

Clients must not decide the official winner, lava collision, or authoritative power-up collection.

## 10.4 Input synchronization

Clients send input state or input events to the host, not arbitrary authoritative positions.

Suggested input payload:

```ts
interface PlayerInputMessage {
  type: "PLAYER_INPUT";
  matchId: string;
  sequence: number;
  clientTime: number;
  input: {
    left: boolean;
    right: boolean;
    jumpPressed: boolean;
    jumpHeld: boolean;
    usePowerUp: boolean;
  };
}
```

The host validates input rate, player identity, match state, and sequence ordering.

Do not accept client-supplied position or velocity as authoritative state.

## 10.5 Snapshot synchronization

Suggested starting rates:

| Data | Rate |
|---|---:|
| Authoritative simulation | 60 ticks/s |
| Client input updates | Up to 30 Hz |
| Host snapshots | 20 Hz |
| Discrete gameplay events | Event-based |
| Lobby state | Event-based |

Keep simulation and network sending loops separate.

Use interpolation for remote players. Use local prediction and reconciliation only where needed; start with the simplest stable implementation.

## 10.6 Snapshot data

Example conceptual state:

```ts
interface PlayerSnapshot {
  playerId: string;
  x: number;
  y: number;
  velocityX: number;
  velocityY: number;
  facing: "left" | "right";
  grounded: boolean;
  alive: boolean;
  activePowerUp: string | null;
}

interface GameSnapshot {
  type: "GAME_SNAPSHOT";
  matchId: string;
  tick: number;
  elapsedMs: number;
  lavaY: number;
  highestLivingPlayerY: number;
  players: PlayerSnapshot[];
}
```

Do not send static platform definitions in every snapshot.

## 10.7 Platform synchronization

Use a deterministic seed to generate platform layouts.

The host remains authoritative for:
- Layer generation decisions.
- Platform activation and deactivation.
- Crumbling and falling events.
- Power-up placement.
- Any event that changes collision state.

Clients may reproduce static layout from the seed, but must receive authoritative dynamic events.

## 10.8 Message protocol

Client to host:

- `JOIN_ROOM`
- `PLAYER_READY`
- `PLAYER_INPUT`
- `USE_POWERUP`
- `REQUEST_REMATCH`
- `PING`

Host to client:

- `ROOM_STATE`
- `MATCH_START`
- `GAME_SNAPSHOT`
- `PLATFORM_CREATED`
- `PLATFORM_STATE_CHANGED`
- `PLATFORM_DESTROYED`
- `POWERUP_SPAWNED`
- `POWERUP_COLLECTED`
- `POWERUP_EFFECT`
- `PLAYER_ELIMINATED`
- `MATCH_FINISHED`
- `PONG`
- `ERROR`

Every message should include a type and the relevant payload. Gameplay messages should include a match identifier. Use sequence numbers or tick numbers where ordering matters.

Validate incoming payloads at runtime. TypeScript types alone do not validate network data.

## 10.9 Disconnect handling

For MVP:

- If a non-host player disconnects, mark them disconnected and remove them from active play.
- If the host disconnects, end the match for all clients and show a connection error.
- Host migration is explicitly out of scope.
- Provide a clear return-to-menu action.
- Do not leave stale room state active after disconnection.

---

# 11. Technical Stack

| Layer | Technology |
|---|---|
| UI framework | React |
| Build tool | Vite |
| Language | TypeScript |
| 2D game engine | Phaser 3 |
| Physics | Phaser Arcade Physics |
| Networking | PeerJS |
| Transport | WebRTC |
| Random generation | Seeded PRNG |
| Optional UI state | Zustand |
| Deployment | GitHub Pages |

## 11.1 Separation of responsibilities

**React**
- Main menu.
- Lobby.
- Settings.
- Room code interface.
- Results screen.
- HTML overlays and accessibility-friendly UI.

**Phaser**
- Game rendering.
- Player entities.
- Platform entities.
- Physics.
- Camera.
- Lava.
- Power-up world objects.
- In-game particles and animations.

**Networking layer**
- Peer connections.
- Message validation.
- Host authority.
- Input handling.
- Snapshot distribution.
- Connection lifecycle.

Avoid implementing the same gameplay state independently in React and Phaser. Define a clear interface between the React application and the Phaser game instance.

---

# 12. Suggested Project Structure

Use this as a target structure. Adapt it to the repository if an established structure already exists.

```text
src/
  app/
    App.tsx
    router.tsx

  components/
    Button.tsx
    Modal.tsx
    PlayerCard.tsx
    RoomCode.tsx

  pages/
    MainMenu.tsx
    Lobby.tsx
    GamePage.tsx
    Results.tsx

  game/
    config/
      gameConfig.ts
      physicsConfig.ts
      platformConfig.ts
      lavaConfig.ts
      powerUpConfig.ts

    scenes/
      BootScene.ts
      PreloadScene.ts
      GameScene.ts

    entities/
      Player.ts
      Platform.ts
      PowerUp.ts
      Lava.ts

    systems/
      MovementSystem.ts
      CameraSystem.ts
      PlatformGenerator.ts
      ReachabilityValidator.ts
      PowerUpSystem.ts
      LavaSystem.ts
      EliminationSystem.ts

    networking/
      PeerManager.ts
      RoomManager.ts
      HostAuthority.ts
      NetworkClient.ts
      StateSynchronizer.ts
      NetworkProtocol.ts

    world/
      WorldGenerator.ts
      SeededRandom.ts

    ui/
      GameHUD.ts
      PlayerIndicator.ts
      PowerUpIndicator.ts

  store/
    gameStore.ts
    lobbyStore.ts

  types/
    player.ts
    platform.ts
    network.ts
    game.ts

  utils/
    math.ts
    constants.ts

  assets/
    sprites/
    backgrounds/
    platforms/
    characters/
    effects/
    audio/
```

Do not create empty files for every item immediately. Add modules when their responsibilities are implemented.

---

# 13. Core Type Definitions

Use explicit domain types. The following are conceptual starting points; refine them as implementation progresses.

```ts
export type MatchStatus =
  | "waiting"
  | "countdown"
  | "playing"
  | "finished"
  | "cancelled";

export type PlatformType =
  | "normal"
  | "ice"
  | "crumbling"
  | "phase"
  | "bouncy"
  | "falling";

export type PowerUpType =
  | "double-jump"
  | "speed-boost"
  | "squid-ink"
  | "shockwave"
  | "shield";

export type PlayerStatus =
  | "connected"
  | "disconnected"
  | "eliminated";

export interface PlayerState {
  playerId: string;
  characterId: string;
  x: number;
  y: number;
  velocityX: number;
  velocityY: number;
  facing: "left" | "right";
  isGrounded: boolean;
  status: PlayerStatus;
  activePowerUp: PowerUpType | null;
}

export interface PlatformState {
  platformId: string;
  type: PlatformType;
  x: number;
  y: number;
  width: number;
  height: number;
  active: boolean;
  stateChangedAt?: number;
}

export interface MatchState {
  matchId: string;
  seed: number;
  status: MatchStatus;
  elapsedMs: number;
  lavaY: number;
  players: PlayerState[];
}
```

Keep network DTOs separate from Phaser game objects. Never serialize Phaser objects directly.

---

# 14. Development Roadmap

Implement the game in the following phases.

## Phase 0 — Repository Inspection and Foundation

Tasks:
- Inspect existing repository.
- Confirm package manager and scripts.
- Confirm Vite, React, and TypeScript setup.
- Install Phaser 3.
- Create a minimal Phaser scene mounted inside React.
- Confirm asset loading works in development and production base paths.
- Establish linting and type checking if absent.

Acceptance criteria:
- App starts successfully.
- Phaser canvas renders inside the React page.
- No critical console errors.
- Production build succeeds.

## Phase 1 — Single-player Core Prototype

Tasks:
- Create placeholder player sprite.
- Implement horizontal movement.
- Implement jumping and collision.
- Add starting ground.
- Add normal platforms.
- Add vertical scrolling camera.
- Add lava.
- Add elimination.
- Add basic procedural platform generation.
- Add seeded random generation.
- Add reachability validation.

Acceptance criteria:
- Player can move and jump reliably.
- Player can land on platforms.
- Camera follows vertical progression.
- Lava rises at the configured speed.
- Touching lava eliminates the player.
- Generated routes are reachable without power-ups.
- Gameplay can be tested without networking.

## Phase 2 — Platform Variety

Tasks:
- Ice platform.
- Crumbling platform.
- Phase platform.
- Bouncy platform.
- Falling platform.
- Platform visual and audio feedback.
- Platform generation probabilities by progression.

Acceptance criteria:
- Each platform has a distinct, understandable behavior.
- Dynamic platform state is deterministic in local testing.
- No platform type creates unavoidable traps.

## Phase 3 — Power-ups

Tasks:
- Power-up spawn system.
- Pickup collision.
- One-slot inventory.
- Double Jump.
- Speed Boost.
- Squid Ink.
- Shockwave.
- Shield.
- HUD indicator and activation feedback.

Acceptance criteria:
- Power-ups can be collected and activated.
- Durations and cooldowns are configurable.
- Effects can be reset correctly.
- No power-up permanently breaks normal movement.

## Phase 4 — Multiplayer Foundation

Tasks:
- PeerJS integration.
- Room creation.
- Room joining.
- Room code handling.
- Maximum six-player validation.
- Ready state.
- Host authority.
- Input message protocol.
- Authoritative simulation.
- Snapshot broadcasting.
- Remote player interpolation.
- Connection status and disconnect handling.

Acceptance criteria:
- Two to six browser clients can join the same room.
- Host and clients agree on match start.
- Player movement is synchronized.
- Dynamic platform and lava state are consistent.
- Invalid or stale messages are rejected.
- Disconnects do not leave ghost players.

## Phase 5 — Full Match Flow

Tasks:
- Countdown.
- Match timer.
- Elimination notifications.
- Spectator mode.
- Winner detection.
- Results screen.
- Rematch.
- Return to lobby.

Acceptance criteria:
- A match can run from lobby to winner screen.
- Eliminated players cannot affect gameplay.
- Winner detection is host-authoritative.
- Rematch resets all match-specific state correctly.

## Phase 6 — Visual Polish and Deployment

Tasks:
- Final pixel-art environment.
- Character sprites and animations.
- Platform sprites.
- Lava animation.
- Particle effects.
- Sound effects and music.
- Main menu and lobby polish.
- Settings.
- Responsive layout for supported desktop sizes.
- GitHub Pages deployment.
- Multiplayer testing with six players.

Acceptance criteria:
- Production build works on GitHub Pages.
- Asset paths work under the configured base path.
- No critical runtime errors.
- Stable target performance on supported desktop browsers.
- Six-player match has been tested under realistic network conditions.

---

# 15. Testing Strategy

## 15.1 Local gameplay tests

Test:
- Jump height and horizontal reach.
- Landing edge cases.
- Coyote time.
- Jump buffering.
- Ice friction.
- Crumbling platform timing.
- Phase platform transitions.
- Falling platform behavior.
- Lava collision.
- Camera follow and bounds.
- Procedural reachability.

## 15.2 Procedural generation tests

For a large set of seeds:

- Generate multiple consecutive layers.
- Verify at least one reachable route per layer.
- Verify no required platform is below lava.
- Verify generation terminates within a bounded number of attempts.
- Verify identical seeds produce identical static layouts.

## 15.3 Multiplayer tests

Test with multiple browser tabs and separate devices:

- Two-player room.
- Six-player room.
- Host leaves.
- Client leaves.
- Connection fails during lobby.
- Connection drops during gameplay.
- Delayed and out-of-order messages.
- High latency.
- Power-up collection contention.
- Simultaneous elimination.
- Rematch after a completed match.

## 15.4 Performance targets

Aim for:
- 60 FPS on typical desktop hardware.
- Bounded active platform count.
- Bounded particle count.
- No unnecessary React re-rendering per physics tick.
- Compact network snapshots.
- No unbounded event listeners or timers.

Performance targets must be measured rather than assumed.

---

# 16. MVP Scope and Explicit Non-goals

Do not implement these in the initial MVP:

- User accounts.
- Persistent database.
- Global leaderboard.
- Ranked matchmaking.
- Public matchmaking.
- Host migration.
- Multiple maps.
- Mobile touch controls.
- Character stat differences.
- Cosmetics shop.
- Complex boss fights.
- Persistent progression.
- Advanced replay system.

The MVP should focus on a complete, reliable match with room-code multiplayer.

---

# 17. Important Engineering Constraints

1. **Host authority:** clients cannot decide official player positions, eliminations, or winners.
2. **Deterministic generation:** share the match seed and version the generation algorithm if needed.
3. **Runtime validation:** validate all incoming network messages.
4. **Bounded generation:** procedural generation must have retry limits and a safe fallback.
5. **Fixed simulation timestep:** do not tie authoritative physics to rendering frame rate.
6. **Separation of concerns:** React UI, Phaser simulation, and networking must remain distinct.
7. **No unnecessary backend:** do not add a database or account service for the MVP.
8. **Signaling requirement:** document the PeerJS signaling dependency and any deployment configuration.
9. **TURN consideration:** document that some network combinations may require TURN relay support.
10. **Asset licensing:** use original or properly licensed art and audio.
11. **Configuration-driven tuning:** physics, lava, platform probabilities, and power-up values must be configurable.
12. **No fake completion:** test each phase and report incomplete work honestly.

---

# 18. Definition of Done

The MVP is complete when:

- A player can open the web app and create a room.
- Up to five additional players can join using a room code.
- Players can ready up and start a match.
- All players spawn on the same starting ground.
- Players can move and jump across generated platforms.
- The camera scrolls vertically.
- Lava rises and eliminates players.
- Platform types behave correctly.
- The MVP power-ups work and synchronize.
- Eliminated players can spectate.
- The last living player is declared the winner.
- Results are shown.
- Players can rematch or return to the lobby.
- The game can be deployed as a static web app, with the required signaling service configured.
- Core gameplay and networking have been tested with multiple clients.

**Final product goal:** a polished, replayable, dark fantasy pixel-art multiplayer survival platformer where up to six players race upward through a collapsing kingdom to escape the rising lava.
