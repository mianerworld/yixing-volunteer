"""Windows execution of the repository's system_test.py and actual #11 AuthFlow.
Only a new mysqld instance, random loopback ports and a new output/data directory.
"""
from pathlib import Path
import argparse, base64, hashlib, json, os, secrets, socket, subprocess, sys, time, urllib.request, urllib.error, zipfile
import pymysql

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--output', type=Path, required=True, help='New private evidence directory; must not exist')
parser.add_argument('--mysql-bin', type=Path, required=True)
parser.add_argument('--java-home', type=Path, required=True)
parser.add_argument('--check-browse', action='store_true', help='Require #49 list/detail checks in both test modes')
args = parser.parse_args()
if os.name != 'nt':
    parser.error('Windows only; use local.sh on Linux')
root = Path(__file__).resolve().parents[3]
run = args.output.resolve()
run.mkdir(parents=True, exist_ok=False)
mysql_bin = args.mysql_bin.resolve()
java_bin = args.java_home.resolve() / 'bin'
jar = root / 'backend/participation/target/participation-0.1.0.jar'

def free_port():
    with socket.socket() as sock:
        sock.bind(('127.0.0.1', 0))
        return sock.getsockname()[1]

port = free_port()
app_port = free_port()
while app_port == port:
    app_port = free_port()
root_password = secrets.token_hex(24)
password = secrets.token_hex(24)
processes = []
files = []
record = {'platform':'Windows', 'scope':'new isolated MySQL; existing system_test.py and actual A JwtService/AuthFlow; no browser', 'modes':{}, 'localShExecuted':False, 'jarSha256':hashlib.sha256(jar.read_bytes()).hexdigest()}

def root_db():
    return pymysql.connect(host='127.0.0.1', port=port, user='root', password=root_password,
                           autocommit=True, ssl={'check_hostname':False})

def seed():
    from pymysql.constants import CLIENT
    with pymysql.connect(host='127.0.0.1', port=port, user='root', password=root_password,
                         autocommit=True, ssl={'check_hostname':False}, client_flag=CLIENT.MULTI_STATEMENTS) as db:
        with db.cursor() as cur:
            cur.execute('DROP DATABASE IF EXISTS yixing_c_test')
            cur.execute('CREATE DATABASE yixing_c_test')
            cur.execute("CREATE USER IF NOT EXISTS 'yxc'@'127.0.0.1' IDENTIFIED BY %s", (password,))
            cur.execute('GRANT SELECT,INSERT,UPDATE,DELETE,CREATE,ALTER,REFERENCES,INDEX ON yixing_c_test.* TO yxc@127.0.0.1')
            cur.execute('USE yixing_c_test')
            for name in ['01_schema.sql','02_demo.sql','03_verify.sql']:
                cur.execute((root/'database'/name).read_text(encoding='utf8'))
                while True:
                    cur.fetchall()
                    if not cur.nextset(): break

def command(args, env, log):
    with open(run/log, 'w', encoding='utf8') as output:
        result = subprocess.run([str(v) for v in args], cwd=root, env=env, stdout=output, stderr=subprocess.STDOUT)
    if result.returncode:
        raise RuntimeError('Check failed: ' + log + '; private log retained')

def stop(process):
    if process.poll() is None:
        process.terminate()
        try: process.wait(timeout=8)
        except subprocess.TimeoutExpired: process.kill(); process.wait(timeout=5)

def start_app(mode, env):
    output=open(run/(mode+'-app.log'),'w',encoding='utf8');files.append(output)
    args=[str(java_bin/'java.exe'),'-jar',str(jar),'--server.port='+str(app_port),'--server.address=127.0.0.1',
          '--spring.config.location=classpath:/application.properties']
    if mode=='demo': args.append('--spring.profiles.active=participation-demo')
    app=subprocess.Popen(args,cwd=root,env=env,stdout=output,stderr=subprocess.STDOUT);processes.append(app)
    for _ in range(120):
        if app.poll() is not None: raise RuntimeError(mode+' app exited; private log retained')
        try:
            with urllib.request.urlopen('http://127.0.0.1:'+str(app_port)+'/api/activities/101', timeout=1) as response:
                if response.status==200: return app
        except (urllib.error.URLError, TimeoutError): pass
        time.sleep(.15)
    raise RuntimeError(mode+' app did not become ready')

def call(path, expected=200, token=None, body=None):
    headers={'Content-Type':'application/json'}
    if token: headers['Authorization']='Bearer '+token
    data=None if body is None else json.dumps(body).encode()
    request=urllib.request.Request('http://127.0.0.1:'+str(app_port)+'/api/'+path,data=data,headers=headers)
    try: response=urllib.request.urlopen(request,timeout=10)
    except urllib.error.HTTPError as error: response=error
    payload=json.loads(response.read())
    if response.status!=expected: raise RuntimeError(path+' unexpected status '+str(response.status))
    return payload.get('data')

try:
    init_log=open(run/'mysql-init.log','w',encoding='utf8');files.append(init_log)
    initialized=subprocess.run([str(mysql_bin/'mysqld.exe'),'--no-defaults','--initialize-insecure',
        '--basedir='+str(mysql_bin.parent),'--datadir='+str(run/'data')], stdout=init_log,stderr=subprocess.STDOUT)
    if initialized.returncode: raise RuntimeError('MySQL initialization failed; private log retained')
    db_log=open(run/'mysql-console.log','w',encoding='utf8');files.append(db_log)
    mysql=subprocess.Popen([str(mysql_bin/'mysqld.exe'),'--no-defaults','--basedir='+str(mysql_bin.parent),
        '--datadir='+str(run/'data'),'--port='+str(port),'--bind-address=127.0.0.1','--mysqlx=OFF',
        '--log-error='+str(run/'mysql.log')],stdout=db_log,stderr=subprocess.STDOUT);processes.append(mysql)
    ready=False
    for _ in range(150):
        if mysql.poll() is not None: raise RuntimeError('Owned MySQL exited; private log retained')
        try:
            with pymysql.connect(host='127.0.0.1',port=port,user='root',password='',autocommit=True,ssl={'check_hostname':False}) as db:
                with db.cursor() as cur:
                    cur.execute("ALTER USER 'root'@'localhost' IDENTIFIED BY %s",(root_password,))
                    cur.execute('SELECT VERSION()');record['mysqlVersion']=cur.fetchone()[0]
            ready=True;break
        except pymysql.err.OperationalError: time.sleep(.2)
    if not ready: raise RuntimeError('New MySQL not ready')
    env={key:value for key,value in os.environ.items() if not key.startswith('SPRING_') and key not in ['JWT_SECRET_BASE64','JWT_SECRET','DEMO_PASSWORD','CHECK_STATS','CHECK_BROWSE']}
    env.update(DB_HOST='127.0.0.1',DB_PORT=str(port),DB_NAME='yixing_c_test',DB_USER='yxc',DB_PASSWORD=password,API_PORT=str(app_port),PYTHONDONTWRITEBYTECODE='1')
    if args.check_browse:
        env['CHECK_BROWSE'] = '1'
    record['checkBrowse'] = args.check_browse
    # local.sh test: same complete claims/UTF8 key bytes, with Base64 provided to the strict normal decoder.
    seed();secret=secrets.token_hex(32)
    env.update(JWT_SECRET=secret,JWT_SECRET_BASE64=base64.b64encode(secret.encode()).decode())
    app=start_app('test',env)
    command([sys.executable,root/'backend/participation/tests/system_test.py'],env,'system-test.log')
    call('activities/101') # existing anonymous published-detail route in #46
    call('activities',expected=401,body={})
    stop(app)
    record['modes']['test']={'result':'PASS','entry':'unmodified system_test.py','anonymousPublishedDetail':200,'anonymousCreate':401}
    # local.sh auth-test: actual A JwtService.issue, compiled with this exact business JAR's libraries.
    seed();env.pop('JWT_SECRET');env['JWT_SECRET_BASE64']=base64.b64encode(secrets.token_bytes(32)).decode()
    extracted=run/'issuer'
    with zipfile.ZipFile(jar) as archive:
        for entry in archive.infolist():
            if entry.filename.startswith('BOOT-INF/lib/') and entry.filename.endswith('.jar'):
                archive.extract(entry,extracted)
    classpath=str(extracted/'BOOT-INF/lib/*')
    base=root/'backend/src/main/java/cn/edu/hebut/yixing'
    command([java_bin/'javac.exe','-encoding','UTF-8','-proc:none','-cp',classpath,'-d',extracted,
        base/'security/UserRole.java',base/'auth/Account.java',base/'auth/JwtService.java',root/'backend/participation/tests/AuthFlow.java'],env,'issuer-compile.log')
    app=start_app('auth-test',env)
    command([java_bin/'java.exe','-cp',str(extracted)+os.pathsep+classpath,'AuthFlow'],env,'auth-test.log')
    stop(app);record['modes']['auth-test']={'result':'PASS','entry':'unmodified AuthFlow.java and actual A JwtService.java'}
    # Explicit demo profile must keep its own raw key, even when a different formal key is present.
    seed();env['JWT_SECRET']=secrets.token_hex(32);env['DEMO_PASSWORD']=secrets.token_hex(12)
    app=start_app('demo',env)
    data=call('auth/login',body={'username':'vol_a','password':env['DEMO_PASSWORD']})
    profile=call('users/me',token=data['accessToken'])
    if profile['id']!=11: raise RuntimeError('Demo profile mismatch')
    stop(app);record['modes']['demo']={'result':'PASS','loginAndProfile':200,'formalKeyPresentButIsolated':True}
    record['result']='PASS'
finally:
    for process in reversed(processes):
        if process.poll() is None:
            if process is globals().get('mysql'):
                try:
                    cleanup_env=dict(os.environ,MYSQL_PWD=root_password)
                    subprocess.run([str(mysql_bin/'mysqladmin.exe'),'--no-defaults','--host=127.0.0.1','--port='+str(port),'--user=root','shutdown'],env=cleanup_env,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,timeout=10)
                except Exception: pass
            stop(process)
    for output in files: output.close()
    record['ownedProcessesStopped']=all(process.poll() is not None for process in processes)
    (run/'results.json').write_text(json.dumps(record,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
print(json.dumps({'output':str(run),**record},ensure_ascii=False,indent=2))