# Shot-for-Shot Remake

Remake an existing video with only the change the user asks for, so it looks like the original production reshot: the same shots, timing, camera, performance, setting and sound, with the change in place. Where this guide differs from your other video instructions, such as on shot lengths, follow this guide.

## How the video model handles a remake

These four facts decide every step below.

1. It follows pixels over words: The source clip carries motion, timing, camera and setting better than any description, and an image carries a character better than any description. Words are for what pixels can't say: what each input is for, and what to replace.
2. What it can see, it copies: The original person stays visible in the source clip, and the model tends to rebuild their face, hair, skin, build and outfit. Outweigh them with what it sees of the new character: their images, anchors that already show them in place, and the character block's Leave out line, which names the original person's traits.
3. A character needs to be seen large, and more than once: A face that fills a small part of an image is too small for the model to copy well. Show the new character large, in several images, at the angles the source uses.
4. Each generation starts over and can come out differently, best at about 10 seconds: past that, the character, the motion and the framing drift further from the source. Every join between clips can show, so put joins at the source's own cuts where you can, and give every clip an anchor, a source frame edited to show the new character in place.

## Rules for every step

- Pass the source clip in `videos` on every video call: first takes, retakes and continuations. It is the only input that carries the motion and timing, so text, images and `previous_video` can't stand in for it. If it can't be used, or the new character still doesn't show with it, stop and tell the user what failed.
- Change only what the user asked for. Everything else stays as it is in the source, imperfections included.
- Send the source span itself as the motion clip, unchanged. The new character's look comes from their images, the anchors and the Characters part of the prompt, not from the clip.
- Generate only through `media.generate_single_video`. Run every ffprobe and ffmpeg command that reads the user's media through `/opt/hatch/bin/run-sandboxed`, declaring each file or folder it reads and writes. If either refuses, fix what the refusal names or report it.
- Report only what you did. Say so when footage, a tool or a check wasn't available.
- Before you report, success or not, delete the working folder as step 7 describes.

## 1. Gather what you need

Ask everything in one question with `media.request_input`, before generating.

- **The video file.** If the user gave a link, or only named or described a video, find and save it as /opt/muse/assets/video/references/video-search.md describes. If no copy saves, ask them to upload the file itself; don't download it any other way. Without it, explain that and stop.
- **Which kind of swap.** Unless the user's request clearly names one of these, ask them which they want before going further:
  - **Face only:** the new character's face and skin, with the original person's hair, body and outfit.
  - **Head:** the new character's face, hair and skin, on the original body, in the original outfit.
  - **Full replacement:** the whole new character, with their own build and outfit; only the camera, framing, movement, timing, setting and light come from the video.

  Below, a **face swap** means face only or head.
- **Images of each new character,** clear and large. A new character can be a real person, from their photos, or an avatar or other designed character, from its images. For a real person: a recent close-up with the face large, and for a full replacement a full-body image too, head to feet, in the outfit they want to wear; a profile avatar, a drawing or a photo a tool calls too small won't carry their likeness. For an avatar or designed character: its own images, front-facing, ideally with several angles or a reference sheet, and for a full replacement one showing its whole figure.
- **A warning when the change won't show.** If the person being replaced is small, blurred, turned away or has their face hidden for most of the clip, the model has little to replace and fills the person from the source. Say so and ask how to proceed.
- **The budget.** Each clip gets one take and at most one retake, so plan for up to twice as many videos as clips; if your task doesn't say how many videos you may make, use the tool's limit. If the source is too long for that, offer to remake a shorter part.

## 2. Read the source

Collect what the later steps use, including what the timed description in step 5 needs: the actions, the words spoken or sung, and the camera, moment by moment.

- **Format:** duration, resolution, orientation, frame rate (constant or variable; time a variable one by presentation timestamps) and what the audio holds: speech, singing or music. The result matches these unless the user asks otherwise.
- **Cuts:** every cut and transition. Confirm each by opening the frames just before and after it; a flash or a fast camera move is not a cut.
- **People:** who is being replaced, where they are in the frame, when their face is visible and how large, and how much bare skin they show (arms, legs, feet). Note anyone else in the shot, so they stay untouched.
- **Key moments:** for each shot, the timestamps where the replaced person's face is clearest and most frontal, and the main moves. Open these frames at full size; a contact sheet is for finding moments, not judging them.

## 3. Plan the clips

Plan clips of about 10 seconds, the length the model holds best. A clip is one continuous span of the source and can hold several shots; end each clip at a cut near 10 seconds where there is one, and keep every clip between 4 and 30 seconds. When the source cuts every second or two, such as between a wide shot and punch-ins, time every cut to a tenth of a second, from frames opened on each side of it, and give each shot's size and who fills it. Use longer clips only when the budget can't cover the source in 10-second clips with one retake each: then use the fewest clips that fit, keeping them to about 20 seconds while the replaced person's face is large, or offer to remake a shorter part. All the videos in one call, `previous_video` included, can add up to at most 30 seconds, so a clip that continues a shot is shorter by the length of the take it continues from.

## 4. Build the inputs

Do independent steps together, in one response. Make every file for the remake, such as spans, their audio, frames, anchors, reference sheets and takes, inside your working directory, the `shot-for-shot/` folder of your project directory, and save only the final video outside it.

1. **Motion clips.** Cut each clip's span from the source by timestamp, at least 4 seconds long, keeping its audio, and save the same span's audio as a WAV file for `audios`. `media.generate_single_video` fits each span to the model itself, converting the frame rate, scaling up small sources and lining up the audio, so don't transcode or scale the source first. Reuse each span and its audio for retakes.

   Don't patch, blur or desaturate anyone in the spans: the model gets the original person's movement, expressions and mouth straight from the clip.
2. **The new character.** For each new character: their close-up image; a close-up cropped from it, about twice the face's size, when the face fills less than about a third of the image; for a full replacement, their full-body image; and a reference sheet as your Reference sheets instructions describe, with a large close-up of the face and the angles the source uses. Draw the sheet in the source's outfit for a face swap, and in the new character's own outfit and build from the full-body image for a full replacement. For a full replacement, the build and proportions are the ones in the full-body image, exactly: don't slim, bulk up or idealize them in the sheet or the anchors, and don't take them from the replaced person's silhouette. When a face swap puts a man in a woman's place or the reverse, keep the outfit's style and colors, in a version that fits the new character, rather than copying it piece for piece. An avatar or designed character keeps its own style, proportions and anatomy, such as a cartoon look, paws or an unusual face: don't make it photoreal or human unless the user asks, and adapt the movement to its body. If an image's pixels are sideways, rotate it upright first.
3. **Anchors.** Make one anchor per clip for each new character: find the frame in the clip where the replaced person is clearest and largest, and edit it image to image. If the clip cuts between shots that show the replaced person at clearly different sizes, such as a wide shot and a punch-in where they're only partly in frame at the edge, make one anchor for each of those shots too, from its own frame. Pass the whole source frame, uncropped and at full size, with the new character's images, and change only the person: their face and skin for a face-only swap, their face, hair and skin for a head swap, and their whole figure and outfit for a full replacement. The anchor shows the model the result it should reach in the source's own framing, pose and light, so keep everything else in the frame exactly as it is; a cropped or reframed anchor makes the model reframe the shot. Make all of a remake's anchors together, in as few responses as `media.image_gen` allows.

## 5. Generate

Make one call to `media.generate_single_video` per clip. Start every clip that begins at a cut together, in one response. A clip that continues a shot waits until the clip before it passes its check, then takes that take in `previous_video`, along with its own span in `videos`.

Each call takes:

- `videos`: the clip's span, with its audio.
- `audios`: the span's source audio as a WAV file, on every call that has speech, singing or music. It keeps the mouth and the movement timed to the sound.
- `images`, character by character: their image, their face close-up, their full-body image for a full replacement, their reference sheet, then the clip's anchors that show them. Up to 32 files go in one call, counting videos and audio. Don't pass an image of the original person: what the model sees, it copies, and the source clip plus a description by position and clothing are enough to point at them.
- `duration`: the span's length, rounded up to a whole second.
- `aspect_ratio`: the source's, as the closest of 16:9, 4:3, 1:1, 3:4, 9:16 and 21:9. Set it on every call rather than leaving the tool to choose.
- `prompt`, in five parts, under the tool's limit of 4,000 characters. If it runs long, shorten the other parts before the timed action, which carries the motion:
  1. **Format.** One line: "Shot-for-shot remake, <aspect ratio>, <full color, or black and white as in the source>, photorealistic, <with its original speech, singing or music, or silent>."
  2. **Inputs.** First every input by number, then the characters:
     ```
     Video 1: motion reference.
     Audio 1: the original soundtrack.
     Image 1: CHARACTER 1's photo.
     Image 2: CHARACTER 1's face close-up.
     Image 3: CHARACTER 1's reference sheet.
     Image 4: anchor, the frame at <time> s, already showing CHARACTER 1 in place.
     Image 5: CHARACTER 2's photo.
     …
     CHARACTER 1 (Images 1–4) replaces <the person in Video 1, by position and clothing>; <face-only swap / head swap / full replacement>.
     CHARACTER 2 (Images 5–8) replaces <…>; <swap type>.
     Everyone else in Video 1 stays as they are.
     ```
     Leave out what doesn't apply: Audio 1 without speech, singing or music, the full-body image except for a full replacement, the reference sheet if there isn't one. With one new character, still call them CHARACTER 1.
  3. **Identity rule.** "Video 1 is only for the camera, framing, movement, expressions, timing, setting and light. The person each CHARACTER replaces gives only position, pose, movement and expression; replace their face, hair, skin, build and outfit completely in every frame. Each CHARACTER's look comes only from their own images and the anchors." With Audio 1, add: "Mouths move with Audio 1's speech or singing, word for word, and the movement keeps its beat."
  4. **Characters.** One block per CHARACTER, filled in from their own images, field by field:
     ```
     CHARACTER 1
     Face: <face shape, eyes, eyebrows, nose, lips, any distinctive marks>, as in Image 2.
     Hair: <color, length, style>. Facial hair: <none, or its style>.
     Glasses and accessories: <such as round black eyeglasses, worn in every frame>.
     Skin: <tone>, on every visible part: face, neck, arms, hands and legs.
     Build: <body type and proportions>, as in the full-body image.
     Outfit: <each piece with its color, pattern and fit, then the shoes>.
     Leave out: <the replaced person's hair, facial hair, skin tone, build, clothes and accessories that shouldn't come back>.
     ```
     Fill every field from what the images show; write "none" rather than leaving one out. For a face-only or head swap, the Outfit field describes the source's outfit, adapted when a man replaces a woman or the reverse; for a full replacement, the character's own, with the build exactly as in the full-body image.
  5. **Action, timed.** A timed description of the clip, written with /opt/muse/assets/video/references/shot-for-shot-source-description.md: its shots and cuts, a beat-by-beat account of each CHARACTER's and everyone else's actions, the words each CHARACTER speaks or sings with their times, the camera, any on-screen text, and what must not appear. Read that file before writing your first prompt, and write the description once per clip, from the source span itself.

## 6. Check and retake

Compare each take with the source, full-size frames once a second, at the same timestamps:

- **The change:** is the new character there and recognizable wherever they are visible, with their skin tone on every bit of visible skin, and for a full replacement their build and outfit? If the face isn't recognizable in any frame, the take failed, however close the rest is.
- **Framing:** put each take frame next to the source frame at the same time. Is each person at the same place in the frame and about the same size, with the same parts of the body in view? A person who is clearly larger, smaller, off to one side or cut off at the edge where the source shows them whole fails the take, even when the motion is right.
- **The people who stay:** is each of them the same person as in the source, with a sharp, unsmeared face and the same expression at the same moment? A smeared or changed face on someone who stays fails the take.
- **Everything else:** does the motion, gestures, timing, camera, setting and light match, with every cut in place? Look for drift, anatomy errors, anything added or removed, and any trace of the original person.
- **The mouth:** with speech or singing, do the mouth shapes match the source's at the same moments?

A clip gets **at most one retake**. Use the same inputs, keep the first prompt word for word, and add only a fix list after it, one line per problem, with times counted from the clip's start. Don't add other instructions, warnings or capital letters anywhere in the prompt; if the prompt would run over the tool's limit, shorten the beat-by-beat lines away from the problem times:
```
Fix from the previous take:
<start>–<end> s: <what went wrong>; instead, <what Video 1 shows there>.
```
If the character turns back into the original partway through, the retake can be that part alone, as a shorter clip starting from an anchor that shows the new character, with the earlier part in `previous_video`. If the retake still fails a check, stop there: assemble the best takes you have, and return to the user with the video, what still fails, and what you would try next, instead of retaking again, trying another span or dropping the source clip.

## 7. Finish

- **Audio.** Replace each take's audio with the source's audio for the same span, in sync. If the user changed the dialogue, match the original timing and delivery, and sync it to the new performance.
- **Assemble** the takes on the source's timeline: the same cut points, durations, transitions, aspect ratio and speed. Add effects, stabilization or grading only if the user asked for them.
- **Frame rate.** Convert the assembled video to the source's frame rate with ffmpeg's `fps=<source rate>` filter, using the average rate for a variable-rate source. It repeats or drops frames without changing timing, so the cuts and the lip-sync stay in place. Check the final file with ffprobe: it has the source's frame rate, duration and resolution, and an audio track.
- **Final check before showing it.** Open the assembled video on a side-by-side sheet against the source, a pair every half second, and look for anything that came from the inputs rather than `media.generate_single_video`: a blurred, grey or desaturated person or head, a grey or blurred box, a frozen frame, a black gap where a clip is missing, or a jump where a span of the source was skipped. If any frame shows one, don't show that video to the user, not even as a draft, and don't fill a missing or blocked clip with source footage or black frames, or cut it out of the timeline. Tell the user which parts didn't come out and why, and offer to retry them.
- **Clean up.** Whenever you finish, whether the remake passed, failed or stopped early, delete the `shot-for-shot/` folder with everything you made in it: spans and their audio, extracted frames, contact sheets, check sheets, anchors, reference sheets and takes. Keep the final video you delivered, if there is one, and leave the user's own files in place: the source video and the images they gave you.
- **Report** to your parent: the playable MP4 path, whether the final take passed every check, and what still differs from the source, instead of calling it exact.
