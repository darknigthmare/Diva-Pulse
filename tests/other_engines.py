"""QA-02. WebDriver BiDi (Firefox ESR) and WebKitGTK WebDriver on a disposable origin."""
import os
from pathlib import Path
import socket
import subprocess
import sys
import tempfile
from scene_http import serve_build


def run(engine):
    assert engine in ('firefox','webkitgtk')
    with socket.socket() as sock:
        sock.bind(('127.0.0.1',0))
        port=sock.getsockname()[1]
    with serve_build() as url, tempfile.TemporaryDirectory() as profile:
        env={**os.environ,'PULSE_ENGINE':engine,'PULSE_URL':url,'PULSE_PORT':str(port),
             'XDG_CONFIG_HOME':profile+'/settings','XDG_DATA_HOME':profile+'/data'}
        out=Path(env.get('PULSE_QA_DIR','qa/v37/project'))
        out.mkdir(exist_ok=True,parents=True)
        if engine=='firefox':
            command=[env.get('FIREFOX_BIN','firefox-esr'),'-no-remote','--profile',profile,
                     '--remote-debugging-port',str(port),'about:blank']
        else:
            command=['WebKitWebDriver','--host=127.0.0.1','--port='+str(port)]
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
    for name in sys.argv[1:] or ['firefox','webkitgtk']:
        run(name)
