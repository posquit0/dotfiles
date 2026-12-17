# Neovim and delta on the Grok Bot box

`machine.grok_bot_box` is defined in [grok-bot-box.md](grok-bot-box.md). mise is installed by [grok-bot-box-brew-mise.md](grok-bot-box-brew-mise.md). This page uses that mise binary. It does not install Homebrew and it does not use sudo.

## Install

[`.chezmoiscripts/run_onchange_before_02_grok_bot_box_editors.sh.tmpl`](../.chezmoiscripts/run_onchange_before_02_grok_bot_box_editors.sh.tmpl) runs before files are applied:

- `neovim` 0.13.0, linked to `~/.local/bin/nvim`
- `delta` 0.23.0, linked to `~/.local/bin/delta`

`mise install` is called with an explicit version. `mise use --global` is not used, because it would rewrite the chezmoi-managed mise config. Mise's data directory is forced under `~/.local/share/mise`.

The script is ignored unless `machine.grok_bot_box` is true, and it exits if the user or `$HOME` is not the box. If `~/.local/bin/mise` is missing it fails, because the mise script is supposed to have run first in the same apply.

## How chezmoi finds them

On this machine, `run_onchange_after_03_configure_nvim.sh` calls `~/.local/bin/nvim` rather than `nvim` on `PATH`. Other machines still run `nvim --headless "+Lazy! restore" +qa`.

The chezmoi diff pager is `~/.local/bin/delta --side-by-side` on this machine, so `chezmoi diff` does not depend on `PATH`. Other machines still use `delta --side-by-side`.

If `vi` is not installed, the vim plugin script skips instead of failing the apply. Installing vim would need sudo or another user-local build, and the box editor is neovim. Other machines still run `vi +PlugInstall +qall now`.

## Sudo

No sudo. Binaries are linked under `~/.local/bin`.
