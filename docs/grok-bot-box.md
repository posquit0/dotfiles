# Grok Bot box

The Grok Bot box is a persistent Linux VM:

- user `box`, home `/home/box`
- `/home/box` and `/workspace` survive a reset
- apt packages, `/usr/local`, and `/home/linuxbrew` do not
- no sudo
- chezmoi already classifies it as `machine.type = "virtual"` (same value as other VMs and codespaces)

`machine.type` is too broad to branch on. [`.chezmoitemplates/grok-bot-box`](../.chezmoitemplates/grok-bot-box) sets `machine.grok_bot_box` when all of these are true:

- `.chezmoi.os` is `linux`
- `.chezmoi.username` is `box`
- `.chezmoi.homeDir` is `/home/box`

Other machines, including macOS, get `grok_bot_box = false`. Their rendered files stay as they are.

## chezmoi

`install.sh` installs chezmoi into `~/.local/bin` when it is not already on `PATH`. That directory is under `/home/box`, so the binary survives a reset, and the install does not use sudo. The official installer is `get.chezmoi.io` with `-b ~/.local/bin`.

`chezmoi init --apply` needs the `chezmoi` binary first. On a box where a reset removed it, install that binary (or run the recovery script) and then:

```sh
export PATH="$HOME/.local/bin:$PATH"
chezmoi init posquit0/dotfiles   # skipped when ~/.local/share/chezmoi already exists
chezmoi apply
```

`~/.bashrc` on this machine prepends `~/.local/bin` and the mise shims directory. It also sources `~/.config/grok-bot-box/bashrc.sh` when that file exists, so later installers can hook an interactive shell without editing bashrc again.

## Sudo

Nothing in this detection path uses sudo. Packages are not installed here; tool installers are separate scripts, gated on `machine.grok_bot_box`, and they write under `~/.local`.
