"""Records and drives the isolated demo desktop through Mutter's D-Bus APIs.
Commands arrive as lines on /tmp/luna-demo/cmd (FIFO); replies go to out/ctl.log."""
import os, subprocess, time, signal
import gi
from gi.repository import Gio, GLib

ROOT = '/tmp/luna-demo'
bus = Gio.DBusConnection.new_for_address_sync(
    open(ROOT + '/out/bus').read().strip(),
    Gio.DBusConnectionFlags.AUTHENTICATION_CLIENT | Gio.DBusConnectionFlags.MESSAGE_BUS_CONNECTION, None, None)

def call(name, path, iface, method, args=None):
    return bus.call_sync(name, path, iface, method, args, None, 0, 10000, None).unpack()

def hidpi():
    """2x scale for this virtual monitor only; method 1 = temporary, nothing saved."""
    n, p = 'org.gnome.Mutter.DisplayConfig', '/org/gnome/Mutter/DisplayConfig'
    serial, monitors, _, _ = call(n, p, n, 'GetCurrentState')
    (connector, *_), modes, _ = monitors[0]
    mode = modes[0]
    scale = 2.0 if 2.0 in mode[5] else 1.0
    call(n, p, n, 'ApplyMonitorsConfig', GLib.Variant('(uua(iiduba(ssa{sv}))a{sv})',
         (serial, 1, [(0, 0, scale, 0, True, [(connector, mode[0], {})])], {})))
    print('monitor', connector, mode[0], 'scale', scale, flush=True)
    return connector

RD, SC = 'org.gnome.Mutter.RemoteDesktop', 'org.gnome.Mutter.ScreenCast'
connector = hidpi()
time.sleep(2)
rd = call(RD, '/org/gnome/Mutter/RemoteDesktop', RD, 'CreateSession')[0]
sid = call(RD, rd, 'org.freedesktop.DBus.Properties', 'Get', GLib.Variant('(ss)', (RD + '.Session', 'SessionId')))[0]
sc = call(SC, '/org/gnome/Mutter/ScreenCast', SC, 'CreateSession',
          GLib.Variant('(a{sv})', ({'remote-desktop-session-id': GLib.Variant('s', sid)},)))[0]
stream = call(SC, sc, SC + '.Session', 'RecordMonitor',
              GLib.Variant('(sa{sv})', (connector, {'cursor-mode': GLib.Variant('u', 1)})))[0]
node = []
bus.signal_subscribe(SC, SC + '.Stream', 'PipeWireStreamAdded', stream, None, 0,
                     lambda *a: node.append(a[5].unpack()[0]))
call(RD, rd, RD + '.Session', 'Start')
ctx = GLib.MainContext.default()
while not node:
    ctx.iteration(True)
print('pipewire node', node[0], flush=True)

def session(method, sig, *args):
    call(RD, rd, RD + '.Session', method, GLib.Variant(sig, args))

pos = [800.0, 500.0]
def move(x, y, seconds=0.5):
    """Coordinates are logical; the cursor eases so the recording looks natural."""
    x0, y0 = pos
    steps = max(1, int(seconds * 60))
    for i in range(1, steps + 1):
        t = i / steps
        e = t * t * (3 - 2 * t)
        session('NotifyPointerMotionAbsolute', '(sdd)', stream, x0 + (x - x0) * e, y0 + (y - y0) * e)
        time.sleep(seconds / steps)
    pos[:] = [x, y]

def click(x, y):
    move(x, y)
    for down in (True, False):
        session('NotifyPointerButton', '(ib)', 272, down)
        time.sleep(0.08)

def key(sym):
    session('NotifyKeyboardKeysym', '(ub)', sym, True)
    session('NotifyKeyboardKeysym', '(ub)', sym, False)

def combo(*syms):
    for s in syms:
        session('NotifyKeyboardKeysym', '(ub)', s, True)
    for s in reversed(syms):
        session('NotifyKeyboardKeysym', '(ub)', s, False)

def write(text):
    for ch in text:
        key(ord(ch) if ord(ch) < 256 else 0x01000000 + ord(ch))
        time.sleep(0.035)

SRC = ['gst-launch-1.0', '-q', '-e', 'pipewiresrc', f'path={node[0]}', 'do-timestamp=true']
def shot(name):
    # A still screen sends no frames: nudge the pointer while the grabber waits.
    p = subprocess.Popen(SRC + ['num-buffers=1', '!', 'videoconvert', '!', 'pngenc', '!',
                                'filesink', f'location={ROOT}/out/{name}.png'])
    for i in range(40):
        if p.poll() is not None:
            break
        session('NotifyPointerMotionAbsolute', '(sdd)', stream, pos[0] + i % 2, pos[1])
        time.sleep(0.2)
    else:
        p.kill()

rec = None
def rec_start(name):
    global rec
    rec = subprocess.Popen(SRC + ['keepalive-time=33', '!', 'videorate', '!', 'video/x-raw,framerate=30/1', '!',
        'videoconvert', '!', 'queue', 'max-size-time=4000000000', 'max-size-bytes=0', '!',
        'vp8enc', 'deadline=1', 'cpu-used=6', 'threads=8', 'target-bitrate=24000000', '!',
        'webmmux', '!', 'filesink', f'location={ROOT}/out/{name}.webm'])

def rec_stop():
    global rec
    rec.send_signal(signal.SIGINT)
    rec.wait(timeout=30)
    rec = None

fifo = ROOT + '/cmd'
if not os.path.exists(fifo):
    os.mkfifo(fifo)
ops = {'move': lambda a: move(*map(float, a.split())), 'click': lambda a: click(*map(float, a.split())),
       'type': write, 'key': lambda a: key(int(a, 0)), 'combo': lambda a: combo(*[int(s, 0) for s in a.split()]),
       'shot': shot, 'rec': rec_start, 'stop': lambda a: rec_stop(), 'sleep': lambda a: time.sleep(float(a))}
while True:
    with open(fifo) as f:
        for line in f:
            op, _, arg = line.rstrip('\n').partition(' ')
            try:
                ops[op](arg)
                print('ok', op, arg, flush=True)
            except Exception as e:
                print('erro', op, arg, e, flush=True)
