# Video Presets

A Muse video preset is a ready-made plan for a short video. Each preset file defines the video, the inputs it needs, and how to make it.

## Presets

- Drop It (`/opt/muse/assets/video/presets/drop-it.md`): the user and a full-size character DJ a packed 1990s warehouse rave, filmed on a friend's phone, with a held "wait" before the drop. Matches a 1990s warehouse rave or DJ set, or "Drop it". Needs a photo of the user and a picture of the character.
- Winter-Fest duet (`/opt/muse/assets/video/presets/bavarian-winter-duet.md`): the user and a character perform a comedic Bavarian Schuhplattler duet on a handmade 1990s winter-fest stage. Matches a Schuhplattler, winter-fest or Bavarian dance duet. Needs a photo of the user and a picture of the character.
- Ornaments to Snow Globe Reveal (`/opt/muse/assets/video/presets/snow-globe-toycore.md`): the user and a character hang toy keepsakes of things they did together on a toy Christmas tree, then their toy world is shaken like a snow globe and they dance under the falling snow. Matches a snow globe, Christmas tree decorating or holiday keepsake video. Needs a photo of the user and a picture of the character.
- Gift Box Surprise (`/opt/muse/assets/video/presets/christmas-morning-duet.md`): on a handmade Christmas morning set, the user and a character in matching pajamas swap bobbleheads of each other, then share panettone and hot cocoa. Matches a Christmas morning, gift exchange or bobblehead video. Needs a photo of the user and a picture of the character.

## Inputs

Check what the request and its files already give you, so one question covers everything that's missing.

- A photo of a person: a real photograph of that person, at least 1024 pixels on its shorter side. The user's profile picture works if it meets this.
- A character: if the user hasn't named one, suggest Muse's avatar. The user knows the avatar by its name, so call it that, or use a short description if it has no name. Use the avatar picture named in your brief. If there is none, or you don't know the avatar's name, ask for it with `media.request_input`.
- Use only inputs from the request, its files or the user's answers, and ask for any that are missing.

## Steps

1. Ask one short question with `media.request_input` to settle the preset and any missing inputs:
   - If the request names or matches one preset, name it, say what it makes, and ask the user to confirm.
   - If the user already confirmed a preset in an earlier answer, ask only for missing inputs. If nothing is missing, skip the question.
   - Otherwise, offer the presets that fit, each with what it makes, in the order `ls /opt/muse/assets/video/presets | shuf` gives.
   - End the question with a choice to make something other than a preset, and keep that choice even when the question can't show every preset. If the user picks it, ask what video they want and make it without a preset.
2. Read the preset's file before the writing guidance in your prompt. Where they differ, follow the file, except for inputs, retries and the report, which this guide sets. The file sets the aspect ratio, length, clips, timing and sound unless the user asks otherwise.
3. Make the references the file asks for: a reference sheet for each subject it names, and an opening still if it calls for one. Check each against the supplied pictures.
4. Render the clips in order. For each clip after the first, pass the previous clip in `previous_video`, along with the same references and the next part of the file's timing.
5. Check each take against the file's quality gates. Don't retry a take that fails. Join the clips that pass.
6. Report to your parent the playable MP4 path, any take that failed and the gate it missed, and anything the user must decide. Leave out the checks that passed and your settings.
