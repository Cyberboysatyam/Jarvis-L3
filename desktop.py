"""Fixed Windows operations. Model text is never executed, interpolated into a
command line, or used as a path. No admin rights or third-party libraries."""
import base64
import ctypes as ct
from ctypes import wintypes as wt
import os
from pathlib import Path
import platform
import shutil
import subprocess
import time
import sys
import urllib.parse
import webbrowser


class Problem(Exception):
    """An error suitable for display to the local user."""


WINDOWS = os.name == 'nt'
APPS = {
    'notepad': 'notepad.exe', 'calculator': 'calc.exe', 'paint': 'mspaint.exe',
    'explorer': 'explorer.exe', 'task manager': 'Taskmgr.exe',
    'snipping tool': 'SnippingTool.exe', 'settings': 'ms-settings:',
}
SITES = {
    'google': 'https://www.google.com/', 'youtube': 'https://www.youtube.com/',
    'github': 'https://github.com/', 'gmail': 'https://mail.google.com/',
    'maps': 'https://maps.google.com/', 'calendar': 'https://calendar.google.com/',
    'chatgpt': 'https://chatgpt.com/', 'spotify': 'https://open.spotify.com/',
    'whatsapp': 'https://web.whatsapp.com/', 'drive': 'https://drive.google.com/',
    'leetcode': 'https://leetcode.com/', 'linkedin': 'https://www.linkedin.com/',
}
MEDIA = {'volume up': 0xAF, 'volume down': 0xAE, 'toggle mute': 0xAD,
         'play pause': 0xB3, 'next track': 0xB0, 'previous track': 0xB1}


def os_folder(which):
    buf = ct.create_unicode_buffer(32768)
    n = getattr(ct.windll.kernel32, which)(buf, len(buf))
    if not 0 < n < len(buf):
        raise Problem('Windows system folder unavailable.')
    return Path(buf.value)


def launch(name):
    if name not in APPS:
        raise Problem('This app is not in the approved list.')
    if not WINDOWS:
        raise Problem('Opening this app requires Windows.')
    if name == 'settings':
        os.startfile(APPS[name])
    else:
        root = os_folder('GetWindowsDirectoryW' if name == 'explorer' else 'GetSystemDirectoryW')
        subprocess.Popen([str(root / APPS[name])], cwd=root)
    return 'Launch requested for ' + name + '.'


def open_url(url):
    if WINDOWS:
        os.startfile(url)
    elif not webbrowser.open(url, new=2):
        raise Problem('No browser was available.')
    return 'Sent to your default browser.'


def browse(kind, text):
    if kind == 'site':
        url = SITES[text]
    elif kind in ('search', 'youtube'):
        url = ('https://www.google.com/search?q=' if kind == 'search' else
               'https://www.youtube.com/results?search_query=') + urllib.parse.quote_plus(text)
    else:
        raise Problem('Unknown web action.')
    return open_url(url)


def media(name):
    if not WINDOWS or name not in MEDIA:
        raise Problem('Media keys require Windows and a supported audio device.')
    key = ct.windll.user32.keybd_event
    for _ in range(3 if name.startswith('volume') else 1):
        key(MEDIA[name], 0, 0, 0)
        key(MEDIA[name], 0, 2, 0)
    return 'Media key sent.'


def desktop_window(url):
    if WINDOWS:
        locations = [Path(os.environ[k]) for k in ('ProgramFiles(x86)', 'ProgramFiles', 'LOCALAPPDATA')
                     if os.environ.get(k)]
        for vendor in ['Microsoft/Edge/Application/msedge.exe', 'Google/Chrome/Application/chrome.exe']:
            for folder in locations:
                browser = folder / vendor
                if browser.is_file():
                    try:
                        subprocess.Popen([str(browser), '--app=' + url, '--window-size=1280,830'],
                                         cwd=browser.parent)
                        return
                    except OSError:
                        pass
    open_url(url)


class Blob(ct.Structure):
    _fields_ = [('size', wt.DWORD), ('ptr', ct.POINTER(ct.c_ubyte))]


def protect(data, decrypt=False):
    """DPAPI current-user scope. Only keys pass through this function."""
    if not WINDOWS:
        raise Problem('Use a session key on this system. Saving keys requires Windows.')
    src = base64.b64decode(data, validate=True) if decrypt else data.encode()
    buf = (ct.c_ubyte * len(src)).from_buffer_copy(src)
    inp, out = Blob(len(src), buf), Blob()
    api = ct.WinDLL('crypt32', use_last_error=True)
    call = api.CryptUnprotectData if decrypt else api.CryptProtectData
    call.argtypes = [ct.POINTER(Blob), ct.c_void_p, ct.c_void_p, ct.c_void_p,
                     ct.c_void_p, wt.DWORD, ct.POINTER(Blob)]
    call.restype = wt.BOOL
    if not call(ct.byref(inp), None, None, None, None, 1, ct.byref(out)):
        raise Problem('Windows could not access the key. Please reconnect with a new key.')
    try:
        raw = ct.string_at(out.ptr, out.size)
        return raw.decode() if decrypt else base64.b64encode(raw).decode()
    finally:
        free = ct.windll.kernel32.LocalFree
        free.argtypes, free.restype = [ct.c_void_p], ct.c_void_p
        free(out.ptr)


class Memory(ct.Structure):
    _fields_ = [('length', wt.DWORD), ('percent', wt.DWORD)] + [
        (k, ct.c_uint64) for k in ('total', 'available', 'pf', 'free_pf', 'virt', 'free_virt', 'extended')]


class Power(ct.Structure):
    _fields_ = [('ac', ct.c_ubyte), ('flags', ct.c_ubyte), ('percent', ct.c_ubyte),
                ('saver', ct.c_ubyte), ('remaining', wt.DWORD), ('full', wt.DWORD)]


class Stats:
    def __init__(self, directory):
        self.path = directory
        self.last = None
        self.cpu = None
        self.last_time = 0
        self.read()

    def read(self):
        version = 'Windows 11' if WINDOWS and sys.getwindowsversion().build >= 22000 else platform.system() + ' ' + platform.release()
        d = {'os': version, 'cpu': None, 'ram': None,
             'total': None, 'battery': None, 'ac': False, 'disk': None, 'free': None}
        try:
            total, used, free = shutil.disk_usage(self.path)
            d.update(disk=round(100 * used / total), free=round(free / 2**30, 1))
            times = None
            if WINDOWS:
                api = ct.windll.kernel32
                mem = Memory()
                mem.length = ct.sizeof(mem)
                if api.GlobalMemoryStatusEx(ct.byref(mem)):
                    d.update(total=round(mem.total / 2**30, 1), ram=mem.percent)
                battery = Power()
                if api.GetSystemPowerStatus(ct.byref(battery)) and battery.percent <= 100:
                    d.update(battery=battery.percent, ac=battery.ac == 1)
                idle, kernel, user = (ct.c_uint64() for _ in range(3))
                if api.GetSystemTimes(ct.byref(idle), ct.byref(kernel), ct.byref(user)):
                    times = (idle.value, kernel.value + user.value)
            elif Path('/proc/stat').is_file():
                fields = [int(x) for x in Path('/proc/stat').read_text().splitlines()[0].split()[1:9]]
                times = (fields[3] + fields[4], sum(fields))
                info = {x.split(':')[0]: int(x.split()[1]) for x in Path('/proc/meminfo').read_text().splitlines()}
                d.update(total=round(info['MemTotal'] / 2**20, 1),
                         ram=round(100 * (1 - info['MemAvailable'] / info['MemTotal'])))
            if times and time.monotonic() - self.last_time > .25:
                if self.last and times[1] > self.last[1]:
                    busy = 1 - (times[0] - self.last[0]) / (times[1] - self.last[1])
                    self.cpu = min(100, max(0, round(100 * busy)))
                self.last, self.last_time = times, time.monotonic()
            d['cpu'] = self.cpu
        except (OSError, IndexError, ValueError, KeyError, ZeroDivisionError):
            pass
        return d

    def report(self):
        d = self.read()
        lines = [d['os']]
        if d['cpu'] is not None:
            lines.append(f"CPU load  {d['cpu']}%")
        if d['ram'] is not None:
            lines.append(f"RAM in use  {d['ram']}% of {d['total']} GB")
        if d['free'] is not None:
            lines.append(f"Free disk space  {d['free']} GB")
        if d['battery'] is not None:
            lines.append(f"Battery  {d['battery']}%" + (' · Plugged in' if d['ac'] else ''))
        return '\n'.join(lines)
