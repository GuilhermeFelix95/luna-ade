#!/bin/bash
# Isolated headless GNOME with the demo Luna; runs inside its own D-Bus session.
cd /tmp/luna-demo
echo "$DBUS_SESSION_BUS_ADDRESS" > out/bus
gsettings set org.gnome.desktop.interface color-scheme prefer-dark
gsettings set org.gnome.desktop.interface gtk-theme Adwaita-dark
gnome-shell --headless --no-x11 --wayland-display luna-demo --virtual-monitor 3072x1728 > out/shell.log 2>&1 &
for i in $(seq 60); do [ -S "$XDG_RUNTIME_DIR/luna-demo" ] && break; sleep 0.5; done
sleep 3
env -u DISPLAY WAYLAND_DISPLAY=luna-demo GDK_BACKEND=wayland XDG_DATA_HOME=/tmp/luna-demo/data PATH=/tmp/luna-demo/bin:$PATH \
  /tmp/luna-demo/bin/luna-video > out/luna.log 2>&1 &
wait
