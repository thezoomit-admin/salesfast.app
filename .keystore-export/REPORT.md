# Android keystore export

Play expected SHA1: `2F:44:F0:45:5B:34:12:FE:58:91:42:A3:C2:4E:1A:6A:F9:85:1C:EA`

## No matching keystore on EAS

Use PEM from current default for Play **Request upload key reset**:

- jks: `D:\ZOOMIT\SalesFast\salesfast.app\.keystore-export\com_salesfast_crm__Play upload key 2026-11-12.jks`
- pem: `D:\ZOOMIT\SalesFast\salesfast.app\.keystore-export\com_salesfast_crm__Play upload key 2026-11-12-upload_certificate.pem`
- SHA1: `2f44f0455b3412fe589142a3c24e1a6af9851cea`

## All exports

- `com.salesfast.crm` / Build Credentials 5Bbhfb-V70: SHA1=7e2274d88e1a05aee44e95e841997a09e018ba52 match=false
- `com.salesfast.crm` / Play upload key 2026-11-12: SHA1=2f44f0455b3412fe589142a3c24e1a6af9851cea match=false
- `com.salesfastcrm` / Build Credentials HicocLCCCK: SHA1=2f44f0455b3412fe589142a3c24e1a6af9851cea match=false

Files are in `.keystore-export/` (gitignored). Do not commit.
