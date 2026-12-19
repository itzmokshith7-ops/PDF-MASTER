"""Create a short-lived localhost-only TLS pair for deployment checks."""
import datetime as dt
import ipaddress
from pathlib import Path

from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import rsa

directory = Path(__file__).resolve().parent / "tls"
directory.mkdir(exist_ok=True)
private = directory / "privkey.pem"
chain = directory / "fullchain.pem"
if private.exists() or chain.exists():
    raise SystemExit("Existing TLS files found. Choose an empty test directory before generating a new pair.")
key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
name = x509.Name([x509.NameAttribute(x509.NameOID.COMMON_NAME, "localhost")])
now = dt.datetime.now(dt.timezone.utc)
cert = (x509.CertificateBuilder().subject_name(name).issuer_name(name)
        .public_key(key.public_key()).serial_number(x509.random_serial_number())
        .not_valid_before(now - dt.timedelta(minutes=2)).not_valid_after(now + dt.timedelta(days=7))
        .add_extension(x509.SubjectAlternativeName([x509.DNSName("localhost"),
                       x509.IPAddress(ipaddress.ip_address("127.0.0.1"))]), critical=False)
        .sign(key, hashes.SHA256()))
private.touch(mode=0o600, exist_ok=False)
private.write_bytes(key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8,
                                     serialization.NoEncryption()))
chain.write_bytes(cert.public_bytes(serialization.Encoding.PEM))
print("Local TLS test pair created. Keep the private key out of source control.")
