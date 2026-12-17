"""等自己的假中繼綁定成功，避免並行測試誤接其他房間。"""
import time


def relay_port(proc, log):
    try:
        end = time.monotonic() + 5
        with log.open() as f:
            while time.monotonic() < end and proc.poll() is None:
                line = f.readline()
                if line.startswith('fake server on '):
                    return int(line.split()[-1])
                time.sleep(.03)
        raise RuntimeError(f'假中繼啟動失敗，請檢查 MPPORT 與 {log}')
    except BaseException:
        proc.terminate()
        proc.wait()
        raise
