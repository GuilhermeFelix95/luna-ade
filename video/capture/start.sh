cd /tmp/luna-demo
env -i HOME="$HOME" USER="$USER" PATH="$PATH" XDG_RUNTIME_DIR="$XDG_RUNTIME_DIR" LANG=pt_BR.UTF-8 XDG_CURRENT_DESKTOP=GNOME XDG_SESSION_TYPE=wayland XDG_CONFIG_HOME=/tmp/luna-demo/config setsid nohup dbus-run-session -- /tmp/luna-demo/session.sh > out/session.log 2>&1 &
sleep 14; setsid nohup python3 ctl.py > out/ctl.log 2>&1 &
sleep 5
