#!/bin/sh

# Reinstall chezmoi after a Grok Bot box reset, then apply the dotfiles.
# apt, /usr/local, and /home/linuxbrew are wiped. ~/.local is not.
# No sudo. Refuses to run on any other machine.
#
#   ./recover-grok-bot-box.sh
#
# From the persisted source tree:
#   ~/.local/share/chezmoi/recover-grok-bot-box.sh

set -eu

if [ "$(uname -s)" != "Linux" ] || [ "$(id -un)" != "box" ] || [ "$HOME" != "/home/box" ]; then
	echo "recover-grok-bot-box: only for user box with HOME=/home/box." >&2
	exit 1
fi

bin_dir="${HOME}/.local/bin"
mkdir -p "$bin_dir"
export PATH="${bin_dir}:${PATH}"

if ! command -v chezmoi >/dev/null 2>&1; then
	echo "Installing chezmoi to ${bin_dir}/chezmoi" >&2
	if command -v curl >/dev/null 2>&1; then
		chezmoi_install_script="$(curl -fsSL https://get.chezmoi.io)"
	elif command -v wget >/dev/null 2>&1; then
		chezmoi_install_script="$(wget -qO- https://get.chezmoi.io)"
	else
		echo "curl or wget is required to install chezmoi." >&2
		exit 1
	fi
	sh -c "${chezmoi_install_script}" -- -b "${bin_dir}"
fi

source_dir="${HOME}/.local/share/chezmoi"
if [ ! -d "${source_dir}/.git" ]; then
	chezmoi init posquit0/dotfiles
else
	chezmoi init
fi

# nvim's setup script includes the nvim submodule. init usually checks
# submodules out; this covers a source tree that survived the reset without them.
if [ -f "${source_dir}/.gitmodules" ]; then
	git -C "${source_dir}" submodule update --init --recursive
fi

chezmoi apply
