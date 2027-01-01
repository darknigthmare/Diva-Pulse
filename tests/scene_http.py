"""Fresh HTTP origin for V37 scene tests and optional trusted reference build."""
from contextlib import contextmanager
from functools import partial
from hashlib import sha256
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import os
from pathlib import Path
import threading


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


@contextmanager
def serve_build(root=None):
    root = root or Path(__file__).resolve().parents[1]
    with ThreadingHTTPServer(('127.0.0.1', 0), partial(Quiet, directory=str(root))) as server:
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            yield f'http://127.0.0.1:{server.server_port}/'
        finally:
            server.shutdown()
            thread.join()


def v37_reference():
    path = os.getenv('PULSE_V37_REFERENCE')
    if not path:
        return None
    data = Path(path).read_bytes()
    if sha256(data).hexdigest() != '61d87a5929a91331b699005c4a5582e312a84abf821460fa915091f5b4bfd8ba':
        raise ValueError('Expected Diva Pulse V37 index.html from ea1c815')
    return data.decode('utf-8')


def load_renderer(page, *, mmd=True):
    """Load the isolated source renderer with the same studio cast as the game."""
    src = Path(__file__).resolve().parents[1] / 'src'
    modules = ['core', 'skinning', 'skeleton']
    if mmd:
        modules += ['physics-data', 'segment-contact', 'secondary-physics', 'mmd-core',
                    'mmd-surface', 'mmd-compat']
    modules += ['scene-resources', 'stage-path', 'stage-framing', 'rig-map', 'camera-bounds']
    if mmd:
        modules.append('director-core')
    modules += ['ensemble', 'performer-geometry', 'performer-art', 'performers', 'stage-worlds',
                'studio-geometry', 'studio-roster', 'stage-layout', 'stage-direction', 'stage']
    for module in modules:
        page.add_script_tag(path=src / (module + '.js'))
