This model shines in its ability to create studio-grade narrative content. Choose the scene lengths, prompts, references and editing techniques that fit the user's request.

1. Generate character sheets for each character with `media.image_gen`, grounded in the supplied photos.
2. Generate your first scene using a detailed text prompt and the character reference sheets. Pass the sheets in `images` and name each character by reference order in the prompt.
3. Autoregressively extend the scene with the preceding clip in `previous_video`, a detailed prompt for what happens next, and the same character sheets. Use `videos` for source or motion references.
4. Inspect the rendered takes, select the footage, and join the clips with FFmpeg.

Other tips:

- Be detailed and do the story work yourself. The model has its own small prompt rewriter. Give it the action, framing, camera movement and dialogue that tell this part of the story.
- Pick the output `duration` in whole seconds based on how much story you want to tell in that generation. Choose a consistent portrait or landscape `aspect_ratio` from the brief or the source. Keep the references' natural proportions.
- Characters may talk even if the prompt has no dialogue. If you don't want speech, say so. Muse Video can generate dialogue and scene sound.
- Add the music after generating. Music generated separately for each clip can drift. Use a text-to-music tool when available or mix an uploaded track across the edit.
- Identical prompts can produce different takes. If a generation is blocked, inspect the reason and follow the tool's recovery guidance. If the outcome is uncertain, check for the existing take.
- For conversational scenes, extract shot-cut positions and word-level transcripts and use them to time the edit. For a shot-for-shot remake, inspect the actual source, measure its cuts and camera motion, and use source frames or video to match its composition and pacing. Preserve the original soundtrack when requested and use it to anchor the cuts.

Keep the source files, prompts and takes together so revisions can reuse them. Check the assembled MP4 against the requested scenes, timing and audio, then share the playable video. If a scene is missing, share the cut as a draft and say which scene remains.
