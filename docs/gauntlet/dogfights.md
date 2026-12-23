# Dogfights lane

Flyers fighting flyers, in planes and helicopters: the chase, the lock, the escape, the reversal and the kill. The bar is Ace Combat 7: Skies Unknown (Steam 502500), for the drama and readability of a chase. We're cute and toy-like: the aim is its thrill, framing and clarity, not its look.

It starts from #143, which gave you a choice in a dogfight: leave it (roll, loop, boost, a helicopter's quick climb or drop, flares) or stay in it (hold FIRE to stay on a rival's tail).

Judged on motion, not stills. Each shot is 12 frames 100 ms apart, tiled into one contact sheet per side. Ours are played headless at phone size (932x430) on Normal graphics, on a steady 60 fps clock with the same seed and the same held controls, so two builds replay the same moment. Frames come straight off the 3D canvas, so there's no HUD. Ace Combat 7's side is 12 consecutive frames from its official trailers, and both sides get the same crop. One fresh judge a gate, at most two shots a gate. The frames themselves are kept out of git.

Shots, all on Home Isle in an Eagle against a CPU Bat (Medium), everyone else out of the way:

- **On your tail:** the Bat starts 10 m behind you and you weave gently.
- **Shaking them off:** the same, then a barrel roll (and one with a loop).
- **On their tail:** you start 12 m behind the Bat, steer after it and hold FIRE.
- **A missile after you:** a Jet Raven behind you with its missile ready.
- **Helicopters:** two Apache Parrots nose to nose.

The play gate is a simulator: 60 one-on-one fights a row at Easy, Medium and Hard, 20 seconds each, six pairings of planes (or of helicopters). The rival starts 10 m behind. The person sees the warning, takes 0.4 s to act on it, and flies the way a thumb does: a little late and never quite straight. Escapes are flown the way the warning suggests. "Reversed" is how often you end up behind the one who was chasing you.

## Round 0: where we start

Bar gate, "on their tail" against a chase in Ace Combat 7: lost.

- "The camera never holds the pursuit. The rival leads for about three frames, then drops below the player, nearer the lens and larger, and overlaps the player by frames 11-12. It reads as two characters hovering together, or the rival doing the chasing. Build a target-locked chase camera: low and close behind the player ... rival always ahead in the upper centre and visibly smaller. Keep a minimum trailing gap ..."

Measured: a chasing CPU flew at a spot 3 m in front of your nose, flat out, so it flew into you and stayed there. Staying in a fight on Medium, the two of you spent 7 of 20 seconds within 3 m of each other, and 8% of fights ended with you knocking it out.
