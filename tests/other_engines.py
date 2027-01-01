"""QA-02. WebDriver BiDi (Firefox ESR) and WebKitGTK WebDriver on a disposable origin."""
import os
from contextlib import contextmanager
from pathlib import Path
import select
import shutil
import socket
import subprocess
import sys
import tempfile
from scene_http import serve_build


@contextmanager
def display():
    """Use a separate virtual display when the native engines have no display."""
    if os.environ.get('DISPLAY'):
        yield
        return
    binary=os.environ.get('XVFB_BIN') or shutil.which('Xvfb')
    if not binary:
        raise RuntimeError('Xvfb or an existing DISPLAY is required for native browser qualification')
    out=Path(os.environ.get('PULSE_QA_DIR','qa/v37/project'))
    out.mkdir(exist_ok=True,parents=True)
    with (out/'xvfb.log').open('wb') as log:
        server=subprocess.Popen([binary,'-displayfd','1','-screen','0','1280x800x24','-nolisten','tcp'],
                                stdout=subprocess.PIPE,stderr=log,text=True)
        try:
            if not select.select([server.stdout],[],[],10)[0]:
                raise RuntimeError('Virtual display did not start')
            number=server.stdout.readline().strip()
            if not number.isdigit():
                raise RuntimeError('Virtual display failed; inspect xvfb.log')
            os.environ['DISPLAY']=':'+number
            yield
        finally:
            os.environ.pop('DISPLAY',None)
            server.terminate()
            try:server.wait(timeout=8)
            except subprocess.TimeoutExpired:server.kill();server.wait()
            server.stdout.close()


def run(engine):
    assert engine in ('firefox','webkitgtk')
    with socket.socket() as sock:
        sock.bind(('127.0.0.1',0))
        port=sock.getsockname()[1]
    with serve_build() as url, tempfile.TemporaryDirectory() as profile:
        env={**os.environ,'PULSE_ENGINE':engine,'PULSE_URL':url,'PULSE_PORT':str(port),
             'XDG_CONFIG_HOME':profile+'/settings','XDG_DATA_HOME':profile+'/data',
             'XDG_CACHE_HOME':profile+'/cache'}
        out=Path(env.get('PULSE_QA_DIR','qa/v37/project'))
        out.mkdir(exist_ok=True,parents=True)
        if engine=='firefox':
            command=[env.get('FIREFOX_BIN','firefox-esr'),'-no-remote','--profile',profile,
                     '--remote-debugging-port',str(port),'about:blank']
        else:
            command=[env.get('WEBKIT_DRIVER','WebKitWebDriver'),'--host=127.0.0.1','--port='+str(port)]
        with (out/(engine+'-driver.log')).open('wb') as log:
            browser=subprocess.Popen(command,env=env,stdout=log,stderr=subprocess.STDOUT,start_new_session=True)
            try:
                subprocess.run(['node',str(Path(__file__).with_name('engine_driver.cjs'))],
                               env=env,check=True,timeout=160)
            finally:
                if browser.poll() is None:
                    browser.terminate()
                    try:
                        browser.wait(timeout=8)
                    except subprocess.TimeoutExpired:
                        browser.kill()
                        browser.wait()


if __name__=='__main__':
    with display():
        for name in sys.argv[1:] or ['firefox','webkitgtk']:
            run(name)
