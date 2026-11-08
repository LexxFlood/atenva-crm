"""Append one verified backup to a private OCI bucket using the VM identity."""
import base64
import hashlib
import json
import os
from pathlib import Path
import sys

import oci


def upload(path):
    report = json.loads(Path(str(path) + '.json').read_text())
    size = path.stat().st_size
    # The wrapper can retain free SQLite pages from previous snapshots.
    if size > 64_000_000 or size != report['bytes']:
        raise ValueError('Backup exceeds the verified size bound')
    body = path.read_bytes()
    sha256 = hashlib.sha256(body).hexdigest()
    if sha256 != report['sha256']:
        raise ValueError('Backup digest mismatch')
    checksum = base64.b64encode(hashlib.md5(body, usedforsecurity=False).digest()).decode()
    signer = oci.auth.signers.InstancePrincipalsSecurityTokenSigner()
    client = oci.object_storage.ObjectStorageClient(
        {'region': os.environ['BACKUP_OCI_REGION']}, signer=signer,
        timeout=(10, 60), retry_strategy=oci.retry.DEFAULT_RETRY_STRATEGY)
    name = 'snapshots/' + path.name
    result = client.put_object(
        os.environ['BACKUP_OCI_NAMESPACE'], os.environ['BACKUP_OCI_BUCKET'], name,
        body, content_length=size, content_type='application/vnd.sqlite3',
        content_md5=checksum, if_none_match='*',
        opc_meta={'sha256': sha256, 'snapshot-sha256': report['snapshot_sha256'],
                  'snapshot-version': str(report['version'])})
    if result.status != 200 or result.headers.get('opc-content-md5') != checksum:
        raise ValueError('Remote upload checksum was not confirmed')
    return {'object': name, 'bytes': size, 'sha256': sha256,
            'snapshot_sha256': report['snapshot_sha256'], 'version': report['version'],
            'remote_checksum_verified': True}


if __name__ == '__main__':
    try:
        print(json.dumps(upload(Path(sys.argv[1]))))
    except Exception as error:
        print('Private backup upload failed: ' + type(error).__name__, file=sys.stderr)
        sys.exit(1)
