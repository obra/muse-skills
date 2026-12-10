This model shines in its ability to create studio-grade narrative content. Choose the scene lengths, prompts, references and editing techniques that fit the user's request.

These generation steps are for a new film longer than 30 seconds or a multi-scene video of any duration. Editing saved footage, such as trimming or joining the user's own clips, follows step 4 at any length.

1. Generate character sheets for each character with `media.image_gen`. For the user ("me") or anyone else with a supplied photo, use that photo as their reference instead: a generated sheet of a real person is a second, drifted likeness.
2. Generate your first scene using a detailed text prompt and the character reference sheets. Pass the sheets in `images` and refer to the sheets by position in the prompt (for example, "the first image").
3. Autoregressively extend the scene with the preceding clip in `previous_video`, a detailed prompt for what happens next, and the same character sheets. The result says whether it was joined. Use `videos` for other source or motion references and refer to them by position (for example, "the second video").
4. Inspect the rendered takes and select the footage. Don't re-join extensions the tool already joined; use FFmpeg to join separate scenes or to trim. Keep each clip's audio track when you trim, crop, scale or join them. To change a clip's shape, reframe it with `media.generate_video` rather than cropping or padding it, unless the user asks for that.

Other tips:

- Be detailed and do the story work yourself. The model is bad at generating its own stories. Give it the action, framing, camera movement and dialogue that tell this part of the story.
- Pick the output `duration` in whole seconds based on how much story, action, dialogue is in that generation (4 to 30 seconds per generation; keep a scene of up to 30 seconds in one generation, and split only longer ones, into the fewest generations the story needs). Vary durations across multiple generations to keep the video interesting.
- Choose a consistent portrait or landscape `aspect_ratio` from the brief or the source. Keep the references' natural proportions.
- Characters may talk even if the prompt has no dialogue. If you don't want speech, say so. Muse Video can generate dialogue and scene sound.
- Add the music after generating. Music generated separately for each clip can drift. Use a text-to-music tool when available or mix an uploaded track across the edit.
- Identical prompts can produce different takes. If a generation is blocked, inspect the reason and follow the tool's recovery guidance. If the outcome is uncertain, check for the existing take.
- For a shot-for-shot remake, inspect the actual source, measure its cuts and camera motion, and use source frames or video to match its composition and pacing. Preserve the original soundtrack when requested.

Keep the source files, prompts and takes together so revisions can reuse them. Check the assembled MP4 against the requested scenes, timing and audio, then share the playable video. If a scene is missing, share the cut as a draft and say which scene remains.
