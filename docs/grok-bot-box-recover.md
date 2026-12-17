# Recover the Grok Bot box

After a reset, `chezmoi` is gone if it lived in `/usr/local/bin`. The source checkout at `~/.local/share/chezmoi` is still there when it was created before the reset, because `/home/box` persists.

[`recover-grok-bot-box.sh`](../recover-grok-bot-box.sh) is the entrypoint. It refuses to run unless the OS is Linux, the user is `box`, and `$HOME` is `/home/box`.

It does only this:

1. Install chezmoi into `~/.local/bin` with `get.chezmoi.io` when `chezmoi` is not on `PATH`. That directory survives the next reset.
2. `chezmoi init posquit0/dotfiles` when the source git directory is missing, otherwise `chezmoi init` to regenerate the config.
3. `git submodule update --init --recursive` in the source tree, so the nvim setup script can read `lazy-lock.json`.
4. `chezmoi apply`.

No sudo. It does not call `apt`, `chsh`, or the Homebrew installer.

The script is listed next to `install.sh` in `.chezmoiignore`, so chezmoi does not copy it into the home directory. Run it from a clone or from the persisted source tree.

A full apply also needs the Grok Bot box installers (detection, mise, zsh, nvim, and delta). On `main` before those are merged, apply still runs `nvim` and `git lfs install --system`, which fail on this box. Encrypted files are already skipped when the GPG secret key is absent.
