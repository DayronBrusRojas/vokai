# Deskathon delivery

**Internal deadline:** Saturday, December 12, 2026 at 12:00 p.m. Peru time (UTC−5).

**Organizer deadline:** December 12 at 12:00 p.m. Mexico time (UTC−6), equivalent to 1:00 p.m. in Peru. Keep a 60-minute delivery buffer. The team video limit is two minutes. [Official agenda](https://deskathon.deska.dev/agenda) · [Judging criteria](https://deskathon.deska.dev/premios) · [Event FAQ](https://deskathon.deska.dev/preguntas)

| Criterion | Points | Evidence to show |
| --- | ---: | --- |
| End-to-end outcome | 30 | Submit a real passage, open the generated deck and complete a review. Record from the public commit. |
| Agents do the work | 25 | Show automated selection, meaning resolution and validation. Explain what the app does with tools and what the models decide. |
| Consumer product | 20 | Keep source input, level, edit and review understandable without a walkthrough. |
| Originality | 15 | Demonstrate two senses of one word with exact source context and explain the founder's workflow. |
| Video and description | 10 | Tell the problem, outcome and agent contribution in under two minutes. |
| Deska bonus | 10 | Consider up to seven points for a working community panel, and up to three for agent-callable actions. Show it in the video and document installation if delivered. |

## Demo and video

Choose a short team-written or otherwise rights-cleared English text with two senses of the same word. Keep a verified public article as an alternative source, and practice both URL and paste. Show a few strong cards, one edit, and one review. Make visible whether audio and other assets are available.

| Time | Shot |
| --- | --- |
| 0:00–0:15 | Explain the hours lost preparing one chapter. |
| 0:15–0:35 | Add a real passage and choose level. |
| 0:35–0:58 | Show actual processing status, then explain agent decisions, source evidence, and QA. Label any time cut in the recording. |
| 0:58–1:35 | Reveal two contextual meanings, play English speech, edit one card and complete a review. |
| 1:35–1:55 | Describe the learner benefit, show the repo, and demonstrate Deska only if it works. |

## Submission checklist

- [ ] Public GitHub or GitLab repository with the reviewed commit and accurate setup instructions.
- [ ] Video of no more than two minutes accessible in a signed-out window.
- [ ] Description of who it helps, how to use it, and what the agents do.
- [ ] Optional test URL, verified from a fresh session if submitted.
- [ ] Optional Deska installation instructions and panel evidence if submitted.
- [ ] Submission links opened independently and delivery confirmed by the internal deadline.

## Contingency

Unreliable extraction → use a verified public fixture and show paste if the live page fails. Model limits → use the tested adapter and bounded input. Keep a real recorded successful run, and identify any saved demo result as such. Speech failure → test a supported browser and device and keep all text available. Provider media or deployment delays → drop image generation and public app hosting before cutting the study loop. GitHub credentials → restore approved access before publication. Panel approval or timing → submit the standalone experience.

For a panel spike, reuse the same app contracts and keep its scope to creating a job and opening the deck. Candidate agent-callable actions are `create_deck` and `get_generation_status`. Keep session access narrow. Use official panel installation and review procedures if the integration ships. [Deska panel documentation](https://www.deska.dev/docs/community-panels)
