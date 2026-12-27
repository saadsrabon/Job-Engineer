# Mine

A personal harness: it stores your thoughts and your work as plain Markdown, then compiles them into one context file any AI tool can read. Needs Node 20 and nothing else. It does not depend on the rest of this repository, so you can copy this folder anywhere.

## Start

```bash
node mine/mine.mjs init
```

Fill in `me.md`, `voice.md` and `rules.md` in the vault. Voice matters most: paste a few things you really wrote.

```bash
node mine/mine.mjs think "Small tools beat big plans" --tag work --pin
node mine/mine.mjs work "Launched the new landing page"
node mine/mine.mjs scan ../some-repo
node mine/mine.mjs connect claude
```

`connect claude` installs two Claude Code skills on your computer: `mine` (your context) and `anti-slop`. Run it again after adding things. For another tool, use `connect <its instruction file>`, or run `compile` and paste `context.md`.

## How it fits together

| Part                | What it is                                      | Public?             |
| ------------------- | ----------------------------------------------- | ------------------- |
| `mine.mjs`          | The tool                                        | Yes                 |
| `skills/anti-slop/` | Writing rules and the phrase list               | Yes                 |
| `vault/`            | Your thoughts, work, voice and compiled context | **No, git-ignored** |

Git ignores the vault, so it exists only on the computer where you made it. To back it up or share it between computers, keep it in a **private** repository and point `MINE_HOME` at that folder.

Pinned thoughts are always compiled. Others go in newest first, up to about 12,000 characters; `find` still searches all of them.

To add your own banned phrases, put a `tells.json` in the vault in the same format as `skills/anti-slop/tells.json`.

## Test

```bash
node --test mine/mine.test.mjs
```
