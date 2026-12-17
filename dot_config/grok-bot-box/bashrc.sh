# Sourced from ~/.bashrc on the Grok Bot box only.
# chsh needs sudo and an /etc/shells entry, so the login shell stays bash.
# An interactive bash hands off to the user-local zsh, which reads the
# chezmoi-managed ~/.zshrc. Set GROK_BOT_BOX_NO_ZSH=1 to stay in bash.

if [ -n "${GROK_BOT_BOX_NO_ZSH:-}" ] || [ -n "${ZSH_VERSION:-}" ]; then
  return 0
fi
case $- in
  *i*) ;;
  *) return 0 ;;
esac
zsh="${HOME}/.local/bin/zsh"
if [ -x "$zsh" ]; then
  export SHELL="$zsh"
  # -i so zshrc still loads when this handoff has no tty. -l matches a login shell.
  exec "$zsh" -il
fi
