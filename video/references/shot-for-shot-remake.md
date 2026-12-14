# Shot-for-Shot Remake

Remake an existing video with only the change the user asks for, so it looks like the original reshot. The source video is the blueprint. Keep its composition, editing, pacing, camera, performances, choreography, look and sound unless the user asks otherwise. Aim for fidelity, not reinterpretation. The result should be instantly recognizable, as if the original production had been reshot with the user's changes. Give the model the source clip on every call, not just a description of it. Build every keyframe and setting reference from source frames. Where this guide differs from your other video instructions, such as on shot lengths, follow this guide.

**Rules for every step**

- Analyze the actual footage before generating. Never use titles, thumbnails, descriptions, transcripts, your memory of a famous scene, or a few arbitrary frames in place of analysis.
- Change only what the user asked for.
- Don't polish. Add no cinematic grading, extra drama, stabilization or cleanup, and keep the imperfections that make the source authentic.
- Never claim something you didn't do or couldn't get, such as footage you couldn't access, a conditioning method the model doesn't support, audio stems you couldn't isolate, or a video you didn't generate.
- Pass the source clip in `videos` on every video call: first takes, retakes and continuations. Keep it in even when a take fails its check, the likeness won't hold or time is short. Text, images and `previous_video` can't stand in for it, because the model takes its motion and timing from the clip. If the source clip can't be used, or the new character still doesn't show with it, stop and tell the user what failed.

**Inputs.**
- Required: a video file of the source, and what to change. A link or a name only tells you which video to save or ask for.
- Optional: replacement character images or reference sheets; clothing, object, setting, branding or audio references; new dialogue; output length or aspect ratio; style changes; and elements to add or remove.

Anything the user doesn't supply is inherited from the source.

## Step 1: Analyze the source into a structured prompt

**Get the footage.** Work from the original video file. If they shared a link and you have `media.save_reference_clip`, save the video with it. If no copy saves, or they only named or described a video, ask them with `media.request_input` to upload the video file itself; don't download it any other way. If they can't, tell them the remake needs the file itself, and don't generate.

**Run media tools in the sandbox.** Run every ffprobe and ffmpeg command that reads the source through `/opt/hatch/bin/run-sandboxed`, declaring each file or folder it reads and writes. If a sandboxed run fails, report it instead of running the command directly.

**Record the technical properties:** duration, resolution, aspect ratio, orientation, frame rate, frame count, audio tracks, compression, letterboxing or pillarboxing, and any on-screen text, captions or watermarks. Make the final video match the source's length, resolution, orientation and frame rate, unless the user asks for a different format.

**Split it into shots.** Find every editing boundary:
- cuts: hard, jump, match and hidden
- transitions: crossfades, dissolves, fades and wipes
- speed ramps and freeze frames
- continuous unbroken shots

Confirm each cut by opening the frames immediately before and after it. A flash or a fast camera move is not a cut.

**Extract frames.** Find where the shot changes, then look at those frames.

1. Scan: Where feasible, scan every frame computationally for changes in motion, composition and subject position. Where tools allow, add pose estimation, optical flow or object tracking.
2. Pick frames to view: For each shot, extract at least:
   - the first, middle and last frames
   - frames at action transitions and composition changes
   - frames with key expressions or gestures
   - frames just before and after each camera move

   The first, middle and last frames alone never describe a moving shot. Sample densely during fast or complex motion, such as dance, action, sports, physical comedy or rapid editing. For these, open at least one full-size frame per beat or move. A contact sheet is for finding shots, not for describing them.
3. Record: Note each frame's timestamp and index.

**Describe each shot in this format.** It describes the source as it is, before any change:

- `[SHOT]` ID, start and end timestamps, duration, first and last frame indices, transitions in and out, and the reference frames you extracted.
- `[CHARACTERS]` Each relevant character's role, appearance, clothing, relative scale and starting position.
- `[SETTING]`
  - Environment: architecture, props, background activity, spatial layout relative to the camera and subjects, surfaces, materials and weather.
  - Lighting: direction, intensity, softness, color temperature, practical lights, shadows, reflections, exposure and contrast.
  - Medium: what it was shot on and how that shows, such as grain, blur, compression and color.
- `[DESCRIPTION]`
  - Composition: framing, shot scale, subject placement, negative space, horizon, perspective, foreground and background, and occlusion.
  - Camera: height, angle, apparent focal length, distortion, depth of field and focus behavior.
  - Camera movement: fixed, handheld, stabilized, tracking, panning, tilting, zooming, dollying or more complex. Include shake, autofocus hunting, exposure shifts and accidental reframing.

  Describe what you see. Don't invent lens or camera metadata.
- `[BEAT BY BEAT]` Timestamped intervals at the finest practical resolution. Cover:
  - body, head, hand, foot and facial movement
  - posture, eye direction, gestures, expressions and the emotion they convey
  - interaction with people and objects
  - object, environment and camera movement

  For each movement, give its direction, amplitude, speed, acceleration and rhythm. Mark beats, pauses, impacts, reactions and sync between subjects. Track changes through the whole shot, not just the opening pose. The intervals must add up to the shot's duration.
- `[AUDIO]` Dialogue and sung lyrics, with their timing, cadence, delivery, accent and voice; music; ambient sound; sound effects; and silence.

## Step 2: Define the edit contract

Write two lists:

- Preserve: everything that must match the source. By default, that's composition, camera, setting, pacing, editing, performance, lighting, look, duration and audio.
- Change: only what the user asked for. Examples:
  - replace a person, or turn them into a fictional character
  - add a sidekick
  - swap a product, logo, prop or outfit
  - change the dialogue
  - change the medium
  - move to a new setting while keeping the choreography

Anything not on the Change list is locked. A requested change is never a reason to redesign anything else.

If the change won't be visible in the source's framing, say so before generating and ask how to proceed. This includes a subject who is small, blurred, turned away or has their face hidden for most of the clip: the model copies the original from the source clip, so a swap looks like the original.

## Step 3: Rewrite the structured prompt by the contract

Copy each shot's prompt from Step 1. Edit only the parts the Change list touches, and keep everything else word for word. In `[DESCRIPTION]`, name the source traits that must stay unchanged.

- Shots: keep the shot count, order, durations and rhythm. Don't add cuts to make generation easier. If a model's length limit forces you to split a continuous shot, write it as segments whose seams won't show, each starting where the last one ended. End each clip at a cut where you can. Keep a third of the video budget for regenerations; if your task doesn't say how many videos you may make, use the tool's limit. If the source is too long to cover with a third left, tell the user before generating and offer to remake a shorter part.
- Characters: a replaced or added character takes over the original performance and timing. In `[CHARACTERS]`, name each trait of the new character that differs from the original, including the face and any visible skin, and say not to keep the original. For a nonhuman character, adapt the movement to its anatomy, such as paws, mitten hands, unusual proportions or a nonhuman face. Don't humanize or redesign it.
- Audio: add no music, dialogue or sound effects that aren't in the source or the request. For changed dialogue, keep the original timing and delivery, and keep the surrounding sound.

## Step 4: Generate

1. Reference sheets: A new character is anyone the user puts into the video, whether replacing someone in the source or added. Base each new character on a clear photo of them, and ask the user for one with `media.request_input` if you don't have it. Draw their reference sheet as your Reference sheets instructions describe, in the source's outfit, with a large close-up of the face beside full-body views from the angles the source uses. Make all the sheets in one response. If a sheet is refused, don't pass the source photos to a clip. Make object, costume or setting references only when the change needs them. Make a setting reference by editing a source frame and changing only what the Change list touches, never from text alone.
2. Keyframes: Rebuild each shot's first and last frames, and any frame in between where the change shows most, with the change applied. Make each one by editing the source frame at that timestamp: pass that single frame at full size, with the reference sheets, and change only what the edit contract says. Keep the rest of the frame as it is: framing, placement, pose, expression, lighting and background. Never edit a grid or strip of frames and cut keyframes out of it. Every clip needs at least one keyframe where each new character's face is large and clear. Once the sheets are done, make all the keyframes in one response.
3. Render: Before rendering, transcode the whole source once to exactly 24 fps, keeping its audio. Other frame rates are refused. Make one call to `media.generate_single_video` per clip. A clip covers one span of the source, up to 30 seconds, and can hold several consecutive shots; list each cut in its beats. Use as few clips as the source allows. Start every clip that begins at a cut together, in one response. A clip that continues a shot waits until the clip before it passes its check, then takes that take in `previous_video`. Each call takes:
   - `videos`, required on every call, retakes and continuations included: the span this call covers, cut by timestamp from the 24 fps file, at least 4 seconds long, with its audio kept. Reuse the same span for retakes. Keep the audio in the clip: the model times mouths and motion to it.
   - `images`, in this order:
     - A photo of each new character from the user input.
     - This clip's keyframes.
     - The reference sheets for each new character.
   - `duration`: the span's length, rounded up to a whole second.
   - `prompt`: start with one line saying what each file is for, by its place in the list: the video is the motion reference; each photo, whose it is; each keyframe, its timestamp; each reference sheet, which character it's for. Then paste the shot's rewritten prompt from Step 3, with its `[CHARACTERS]`, `[SETTING]`, `[DESCRIPTION]`, `[BEAT BY BEAT]` and `[AUDIO]` sections, word for word.

   While rendering:
   - Generate only through `media.generate_single_video`. If it refuses a call, fix the input the refusal names, or stop and tell the user what failed.
   - Keep these consistent across shots: identity, anatomy, clothing, environment, lighting, props, screen and movement direction, spatial relationships, medium and color.
   - Watch for identity drift, unintended camera changes and invented actions.
   - Never stitch together hundreds of separately generated stills in place of real motion.
4. Audio: Replace each take's generated audio with the source's audio for the same span, in sync. Don't change the dialogue unless the user asks for it. For changed dialogue:
   - Match the original timing, cadence, emotion, accent and voice.
   - Use an authorized clean voice reference if one is available and supported. Otherwise, use a fitting synthetic voice, or describe the voice in the prompt.
   - Sync the new speech to the new performance.
5. Assemble: Put the takes on the original timeline. Keep the shot order, cut points, durations, transition types, pacing, aspect ratio, playback speed and audio sync. Add transitions, effects, stabilization or grading only if they bring the video closer to the source or the user asked for them.
6. Check: Compare each take with the source, frame by frame, once a second. Open each frame full size; never judge a take from a contact sheet. Answer these questions:
   - Is the change there and recognizable? If it can't be recognized in any frame, the take failed, however close the rest is.
   - Does everything else match? Look for drift in composition, camera, motion, timing, lighting and look, for anatomy errors, for anything added, removed or reordered, and check that every cut in the source is in the take.
   - If there's speech or singing, do the mouths match the audio? Compare the mouth shapes with the source's frames at the same timestamps.

   Regenerate a failed take with a prompt that names what went wrong. Stop when it passes, when a regeneration passes no more of the checks above than the take before it, or when the budget runs out. If the new character turns back into the original partway through a take, regenerate that span as a shorter clip that starts from a keyframe showing the new face, with the earlier part in `previous_video`. When a take fails because the new character isn't there, render the next two takes of that clip together, in one response, and keep the better one: the same inputs can give a different face. If both fail too, stop and tell the user what you tried instead of spending the rest of the budget. Tell the user instead of trying another span or dropping the source clip. Don't skip a regeneration because you expect the model to fall short. In your report, say whether the final take passed every check, and list what still differs from the source instead of calling it exact.
