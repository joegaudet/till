# @till-ts/skills

Installs the Till skill for coding agents.

```bash
npm i -D @till-ts/skills && npx till-skills
```

It writes this file into `.claude/`:

| File                   | What it is                                                                                                               |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `skills/till/SKILL.md` | How to add and read secrets and settings: `till.yml`, the CLI, the host packages, the three guards and the test helpers. |

Run the command again after an upgrade to get the new text. `--dry-run` lists what it writes.

Guide: **https://ember-workbench.dev/till/guide/** · MIT
