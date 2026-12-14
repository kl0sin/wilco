#!/usr/bin/env python3
"""One queue for heavy runs on this machine (a suite, a browser run, a build, the full CI).

  heavy.py [--log FILE] -- cmd...    take the slot (waiting for it), run cmd; with --log its output goes to FILE, which ends with a line "EXIT <code>"
  heavy.py --ci -- cmd...            the same for the full CI: it also holds new runs at the gate while it waits, so it goes next
  heavy.py --light [--log FILE] -- cmd...   a light run (single spec files, a dev server and a browser for a look): it takes no slot and runs beside one heavy run, but waits while the full CI holds the machine, so it never disturbs a CI
  heavy.py --await FILE [SECONDS]    wait in the foreground (default 540 s) until FILE ends with its EXIT line; prints the tail and DONE or PENDING

One run at a time: two browser runs side by side slow each other down until both time out. Locks die with the process, so a crash never leaves one behind."""
import fcntl, os, subprocess, sys, time
# One lock folder for the whole machine, so every worktree's runs share the queue.
D = os.environ.get('WILCO_QUEUE_DIR', os.path.expanduser('~/.cache/wilco-queue'))
os.makedirs(D, exist_ok=True)
a = sys.argv[1:]

def tail(path, n=40):
    try: return open(path, errors='replace').read().splitlines()[-n:]
    except OSError: return []

if a and a[0] == '--await':
    path, limit, t0 = a[1], float(a[2]) if len(a) > 2 else 540, time.time()
    while True:
        t = tail(path)
        if t and t[-1].startswith('EXIT '):
            print('\n'.join(t)); print('DONE'); sys.exit(0)
        if time.time() - t0 > limit:
            print('\n'.join(t[-8:])); print('PENDING: the run is still waiting for the machine or running; call --await again. You are not finished while it is pending.'); sys.exit(0)
        time.sleep(5)

ci = '--ci' in a
light = '--light' in a
log = a[a.index('--log') + 1] if '--log' in a else None
cmd = a[a.index('--') + 1:]
out = open(log, 'w') if log else None
if out: out.write('QUEUED %s\n' % time.strftime('%H:%M:%S')); out.flush()
gate = open(D + '/gate', 'w')
slots = [open(D + '/slot%d' % i, 'w') for i in (1, 2)]  # slot2 is no longer given out; the CI still waits for an old holder of it
if light:
    fcntl.flock(gate, fcntl.LOCK_SH); fcntl.flock(gate, fcntl.LOCK_UN)  # a CI holds the gate for its whole run
elif ci:
    fcntl.flock(gate, fcntl.LOCK_EX)
    for s in slots: fcntl.flock(s, fcntl.LOCK_EX)
else:
    while True:
        fcntl.flock(gate, fcntl.LOCK_SH); fcntl.flock(gate, fcntl.LOCK_UN)
        try:
            fcntl.flock(slots[1], fcntl.LOCK_EX | fcntl.LOCK_NB); fcntl.flock(slots[1], fcntl.LOCK_UN)  # free, or wait for its old holder
            fcntl.flock(slots[0], fcntl.LOCK_EX | fcntl.LOCK_NB); break
        except OSError: time.sleep(5)
if out: out.write('STARTED %s\n' % time.strftime('%H:%M:%S')); out.flush()
# On a Mac the run holds the machine awake (caffeinate -s, on AC power): on the night of 2026-12-14 the lid was shut, the machine slept 5 to 34 s every 50 s, and every stack, browser and timer stopped with it. A sleep that still came is said at the end of the log.
mac = sys.platform == 'darwin'
began = time.strftime('%Y-%m-%d %H:%M:%S')
code = subprocess.call((['caffeinate', '-s'] if mac else []) + cmd, stdout=out, stderr=subprocess.STDOUT if out else None)
if out and mac:
    slept = [l for l in subprocess.run(['pmset', '-g', 'log'], capture_output=True, text=True).stdout.splitlines() if l[:19] >= began and 'Entering Sleep' in l]
    if slept: out.write('\nSLEPT %d times during the run, first at %s (pmset -g log): a failure then is the machine, not the code\n' % (len(slept), slept[0][11:19]))
if out: out.write('\nEXIT %d\n' % code); out.flush()
sys.exit(code)
