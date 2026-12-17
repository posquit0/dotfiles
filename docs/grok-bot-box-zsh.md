# Zsh on the Grok Bot box

`machine.grok_bot_box` is defined in [grok-bot-box.md](grok-bot-box.md). The login shell on the box is bash. `zsh` is not installed after a reset, and changing the login shell with `chsh` needs sudo plus an `/etc/shells` entry. This does not do that.

## Install

[`.chezmoiscripts/run_onchange_before_01_grok_bot_box_zsh.sh.tmpl`](../.chezmoiscripts/run_onchange_before_01_grok_bot_box_zsh.sh.tmpl) installs [zsh-bin](https://github.com/romkatv/zsh-bin) into `~/.local`:

```sh
sh install -d "$HOME/.local" -e no -q
```

`-d "$HOME/.local"` is the user-local prefix (the installer would offer `/usr/local`, which uses sudo). `-e no` does not add the binary to `/etc/shells`. The binary is `~/.local/bin/zsh`.

zsh-bin is Zsh 5.8, statically linked, with no compiler and no root. It is not a current Zsh. The managed zshrc in the `zshrc` submodule does not require a newer release. A newer Zsh would mean `apt install zsh` (sudo) or building from source (compilers, also sudo after a reset).

The script is ignored unless `machine.grok_bot_box` is true, and it exits if the user or `$HOME` is not the box.

## Config

chezmoi already links `~/.zshrc` and `~/.zshenv` to the `zshrc` submodule. That submodule prepends `~/.local/bin` and the mise shims directory.

`~/.config/grok-bot-box/bashrc.sh` is applied only on this machine. `~/.bashrc` sources it when the file exists. For an interactive bash it `exec`s `~/.local/bin/zsh -il`, so the managed `~/.zshrc` loads even when the handoff has no tty. Non-interactive bash, including chezmoi scripts, is left alone. `GROK_BOT_BOX_NO_ZSH=1` keeps an interactive bash.

## Sudo

No sudo. The install prefix is `~/.local`. `/etc/shells` and the login shell are unchanged.
