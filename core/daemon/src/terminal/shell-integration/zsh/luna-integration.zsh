if [[ -n "${_LUNA_ZSH_INTEGRATION_LOADED-}" ]]; then
  return
fi
typeset -g _LUNA_ZSH_INTEGRATION_LOADED=1

autoload -Uz add-zsh-hook

typeset -g _LUNA_ZSH_COMMAND_ACTIVE=0

function _luna_osc633() {
  printf '\e]633;%s\a' "$1"
}

function _luna_precmd() {
  local command_status=$?
  if [[ "$_LUNA_ZSH_COMMAND_ACTIVE" == "1" ]]; then
    _luna_osc633 "D;${command_status}"
    _LUNA_ZSH_COMMAND_ACTIVE=0
  fi
  printf '\e]2;%s\a' "${PWD/#$HOME/~}"
  _luna_osc633 "A"
}

function _luna_preexec() {
  _LUNA_ZSH_COMMAND_ACTIVE=1
  _luna_osc633 "B"
  _luna_osc633 "C"
  printf '\e]2;%s\a' "$1"
}

add-zsh-hook precmd _luna_precmd
add-zsh-hook preexec _luna_preexec
