# Homebrew and mise on the Grok Bot box

`machine.grok_bot_box` is defined in [grok-bot-box.md](grok-bot-box.md). This page is only that machine.

## Homebrew needs sudo, or a prefix this box should not use

The Homebrew Linux install script uses `/home/linuxbrew/.linuxbrew`. Creating that directory needs root (`sudo mkdir` / the install script calls sudo) when the user cannot write there. That prefix is outside `/home/box`, so a box reset deletes it.

Bottles are built for `/home/linuxbrew/.linuxbrew`. A prefix under the home directory, such as `~/.linuxbrew`, avoids sudo and would survive a reset, but Homebrew then skips bottles and builds formulae from source. A from-source build needs compilers and headers from apt (`build-essential`), and those packages are wiped on reset and need sudo to reinstall.

This repo does not install Homebrew on the Grok Bot box.

## mise, in the home directory

[`.chezmoiscripts/run_onchange_before_00_grok_bot_box_mise.sh.tmpl`](../.chezmoiscripts/run_onchange_before_00_grok_bot_box_mise.sh.tmpl) installs mise with the official `https://mise.run` installer:

- binary: `~/.local/bin/mise`
- version: `2026.11.8`, the `min_version` in the managed mise config
- no sudo

It then installs `git-lfs` 3.8.1 with `mise install` and links the binary into `~/.local/bin`. It does not run `mise install` with no arguments, and it does not run `mise use --global`. The managed `~/.config/mise/config.toml` also pins node, terraform, and other tools; `mise use --global` would rewrite that file, which chezmoi owns.

`git-lfs` is here because `run_once_after_03_configure_git.sh` ran `git lfs install --system`. That writes outside `$HOME` and fails without root. On this box the same script runs `~/.local/bin/git-lfs install`, which only updates the user Git config. On every other machine the rendered script is still `git lfs install --system`.

The script is listed in `.chezmoiignore` unless `machine.grok_bot_box` is true, and it exits immediately if the user or home directory does not match the box.
