#!/bin/sh
# Isolated POSIX sandbox E2E test harness for scripts/aegis-xkeen-setup.sh.
# Runs 100% in a temporary directory; never touches /opt, /tmp/.xkeen, or LAN routers.
set -eu

REPO_ROOT="$(CDPATH='' cd -- "$(dirname -- "$0")/.." && pwd)"
SETUP_SCRIPT="${REPO_ROOT}/scripts/aegis-xkeen-setup.sh"

PASS_COUNT=0
FAIL_COUNT=0

SANDBOX_ROOT="$(mktemp -d "${TMPDIR:-/tmp}/aegis-xk-test.XXXXXX")"
cleanup_all() {
    # Stop any leftover watchdog, mock NDMS daemon, or background helper pids inside sandbox temp dirs
    find "$SANDBOX_ROOT" \( -name '.aegis-canary.pid' -o -name '.aegis-canary.pid.sleep' -o -name 'mock_ndms.pid' -o -name 'bg_helper.pid' \) 2>/dev/null | while IFS= read -r _pf; do
        _p="$(cat "$_pf" 2>/dev/null || true)"
        case "$_p" in
            *[!0-9]*|"") ;;
            *) kill -9 "$_p" 2>/dev/null || true ;;
        esac
    done
    rm -rf "$SANDBOX_ROOT" 2>/dev/null || true
}
trap 'cleanup_all' EXIT HUP INT TERM

pass() {
    PASS_COUNT=$((PASS_COUNT + 1))
    printf 'PASS [%02d]: %s\n' "$PASS_COUNT" "$*"
}

fail() {
    FAIL_COUNT=$((FAIL_COUNT + 1))
    printf 'FAIL: %s\n' "$*" >&2
    exit 1
}

assert_eq() {
    if [ "$1" != "$2" ]; then
        fail "$3 (expected='$2', got='$1')"
    fi
}

assert_file_contains() {
    if ! grep -Fq -- "$2" "$1" 2>/dev/null; then
        printf -- '--- FILE %s ---\n' "$1" >&2
        cat "$1" >&2 || true
        printf -- '--- END ---\n' >&2
        fail "$3 (missing '$2' in $1)"
    fi
}

assert_file_not_contains() {
    if grep -Fq -- "$2" "$1" 2>/dev/null; then
        fail "$3 (unexpected '$2' found in $1)"
    fi
}

sha256_of() {
    if command -v sha256sum >/dev/null 2>&1; then
        sha256sum "$1" | awk '{print tolower($1)}'
    else
        shasum -a 256 "$1" | awk '{print tolower($1)}'
    fi
}

mode_str() {
    # shellcheck disable=SC2012
    ls -ld "$1" 2>/dev/null | awk '{print $1}' | cut -c1-10
}

# Build a valid #AEGIS1: bundle file from a JSON payload file
# Args: <json_file> <out_bundle_file> [V1|V1+GZ]
make_bundle() {
    _mb_json="$1"
    _mb_out="$2"
    _mb_fmt="${3:-V1}"
    _mb_b64="${_mb_out}.b64raw"
    if [ "$_mb_fmt" = "V1+GZ" ]; then
        gzip -c "$_mb_json" | base64 | tr -d '\r\n' > "$_mb_b64"
    else
        base64 < "$_mb_json" | tr -d '\r\n' > "$_mb_b64"
    fi
    _mb_sha="$(sha256_of "$_mb_b64")"
    {
        printf '#AEGIS1:---BEGIN AEGIS XKEEN %s---\n' "$_mb_fmt"
        { cat "$_mb_b64"; printf '\n'; } | fold -w 64 | sed 's/^/#AEGIS1:/'
        printf '#AEGIS1:---SHA256:%s---\n' "$_mb_sha"
        printf '#AEGIS1:---END AEGIS---\n'
    } > "$_mb_out"
    rm -f "$_mb_b64"
}

# Create standard payload JSON with configurable options
# Args: <out_json> <scope> <inbound> <multi_key:0|1>
make_payload_json() {
    _mp_out="$1"
    _mp_scope="${2:-device}"
    _mp_inb="${3:-hybrid}"
    _mp_multi="${4:-0}"

    _mp_outbounds='{"outbounds":[{"tag":"proxy","protocol":"vless","settings":{"vnext":[{"address":"203.0.113.77","port":443,"users":[{"id":"11111111-2222-3333-4444-555555555555","encryption":"none"}]}]},"streamSettings":{"network":"xhttp","security":"reality","realitySettings":{"serverName":"example.org","publicKey":"TEST_PUBKEY_SECRET_XYZ987","shortId":"deadbeef","spiderX":"/secret-spider-path"},"xhttpSettings":{"path":"/secret-xhttp-path"}}},{"tag":"direct","protocol":"freedom"},{"tag":"block","protocol":"blackhole"}]}'
    _mp_inbounds='{"inbounds":[{"tag":"redirect","port":1181,"protocol":"tunnel"},{"tag":"tproxy","port":1181,"protocol":"tunnel"}]}'
    _mp_routing='{"routing":{"domainStrategy":"IPIfNonMatch","rules":[{"type":"field","domain":["ext:aegis-site.dat:YANDEX"],"outboundTag":"direct"},{"type":"field","ip":["ext:aegis-ip.dat:YANDEX"],"outboundTag":"direct"},{"type":"field","inboundTag":["redirect","tproxy"],"outboundTag":"proxy"}]}}'
    _mp_dns='{"dns":{"servers":["1.1.1.1"]}}'
    _mp_xkeen='{"xkeen":{"retries_download":3,"retry_delay_download":5,"xray":{"geofile_update":true,"geodata":[{"file":"aegis-ip.dat","url":"https://mock.aegis.test/xray/aegis-ip.dat"},{"file":"aegis-site.dat","url":"https://mock.aegis.test/xray/aegis-site.dat"}]}}}'
    _mp_upd='#!/bin/sh
echo "mock aegis-xkeen-update"
'
    _mp_obs='{"observatory":{"subjectSelector":["proxy-"],"probeUrl":"https://www.gstatic.com/generate_204"}}'

    if [ "$_mp_multi" = "1" ]; then
        jq -n \
            --arg scope "$_mp_scope" \
            --arg inbound "$_mp_inb" \
            --arg f00 "$_mp_obs" \
            --arg f02 "$_mp_dns" \
            --arg f03 "$_mp_inbounds" \
            --arg f04 "$_mp_outbounds" \
            --arg f05 "$_mp_routing" \
            --arg fxk "$_mp_xkeen" \
            --arg fup "$_mp_upd" \
            '{
                v: 1,
                mode: "lazy",
                scope: $scope,
                inbound: $inbound,
                autoUpdate: true,
                autoStart: true,
                pubBase: "https://mock.aegis.test/",
                needSiteDat: true,
                needIpDat: true,
                cron: "17 4 * * *",
                files: {
                    "00_observatory.json": $f00,
                    "02_dns.json": $f02,
                    "03_inbounds.json": $f03,
                    "04_outbounds.json": $f04,
                    "05_routing.json": $f05,
                    "xkeen.json": $fxk,
                    "aegis-xkeen-update.sh": $fup
                }
            }' > "$_mp_out"
    else
        jq -n \
            --arg scope "$_mp_scope" \
            --arg inbound "$_mp_inb" \
            --arg f02 "$_mp_dns" \
            --arg f03 "$_mp_inbounds" \
            --arg f04 "$_mp_outbounds" \
            --arg f05 "$_mp_routing" \
            --arg fxk "$_mp_xkeen" \
            --arg fup "$_mp_upd" \
            '{
                v: 1,
                mode: "lazy",
                scope: $scope,
                inbound: $inbound,
                autoUpdate: true,
                autoStart: true,
                pubBase: "https://mock.aegis.test/",
                needSiteDat: true,
                needIpDat: true,
                cron: "17 4 * * *",
                files: {
                    "02_dns.json": $f02,
                    "03_inbounds.json": $f03,
                    "04_outbounds.json": $f04,
                    "05_routing.json": $f05,
                    "xkeen.json": $fxk,
                    "aegis-xkeen-update.sh": $fup
                }
            }' > "$_mp_out"
    fi
}

# Create a fresh isolated router sandbox case directory
# Sets: CASE_DIR, S_OPT, S_TMP, S_BIN, S_STATE, S_LOG, S_PROC, S_SYS
setup_sandbox() {
    _ss_name="$1"
    unset TEST_SSH_CLIENT || true
    CASE_DIR="${SANDBOX_ROOT}/${_ss_name}"
    S_OPT="${CASE_DIR}/opt"
    S_TMP="${CASE_DIR}/tmp"
    S_BIN="${CASE_DIR}/bin"
    S_STATE="${CASE_DIR}/state"
    S_LOG="${CASE_DIR}/log"
    S_PROC="${CASE_DIR}/proc"
    S_SYS="${CASE_DIR}/sysroot"

    mkdir -p \
        "${S_OPT}/bin" "${S_OPT}/sbin" "${S_OPT}/etc/ssl/certs" \
        "${S_OPT}/etc/xkeen" "${S_OPT}/etc/xray/configs" "${S_OPT}/etc/xray/dat" \
        "${S_OPT}/etc/init.d" "${S_OPT}/etc/ndm/netfilter.d" "${S_OPT}/etc/ndm/schedule.d" \
        "${S_OPT}/var/log/xray" "${S_OPT}/var/log/mihomo" "${S_OPT}/var/spool/cron/crontabs" \
        "$S_TMP" "$S_BIN" "$S_STATE" "$S_LOG" \
        "${S_PROC}/net" "${S_SYS}/lib/modules/4.9-ndm-5"

    # Default CA bundle marker
    printf 'MOCK-CA-BUNDLE\n' > "${S_OPT}/etc/ssl/certs/ca-certificates.crt"

    # Default proc files
    cat > "${S_PROC}/meminfo" <<'EOF'
MemTotal:         262144 kB
MemFree:          120000 kB
MemAvailable:     150000 kB
SwapTotal:             0 kB
EOF
    cat > "${S_PROC}/mounts" <<EOF
/dev/root / squashfs ro 0 0
/dev/sda1 ${S_OPT} ext4 rw,noatime 0 0
tmpfs ${S_TMP} tmpfs rw 0 0
EOF
    printf '4.9-ndm-5\n' > "${S_PROC}/osrelease"
    printf 'comment\nsocket\nmultiport\ndscp\n' > "${S_PROC}/net/ip_tables_matches"
    printf 'TPROXY\nREDIRECT\n' > "${S_PROC}/net/ip_tables_targets"

    # Default kernel modules on flash
    : > "${S_SYS}/lib/modules/4.9-ndm-5/xt_comment.ko"
    : > "${S_SYS}/lib/modules/4.9-ndm-5/xt_TPROXY.ko"
    : > "${S_SYS}/lib/modules/4.9-ndm-5/xt_socket.ko"

    # Default mock state
    printf '5.2.1\n' > "${S_STATE}/ndms_release"
    printf 'SUPER_SECRET_RCI_TOKEN_999\n' > "${S_STATE}/expected_rci_token"
    printf '1\n' > "${S_STATE}/require_rci_token"
    printf 'default via 100.64.0.1 dev eth3\n' > "${S_STATE}/policy_route"
    printf '0\n' > "${S_STATE}/probe_fail"
    printf '0\n' > "${S_STATE}/dirty_stop"
    printf '0\n' > "${S_STATE}/xray_running"
    printf '0\n' > "${S_STATE}/mihomo_running"
    printf '{}\n' > "${S_STATE}/policies.json"
    printf '{"ISP":{"id":"ISP","interface-name":"eth3","global":true,"connected":"yes","defaultgw":true},"Bridge0":{"id":"Bridge0","global":false,"connected":"yes"}}\n' > "${S_STATE}/interfaces.json"
    printf '{"host":[{"ip":"192.168.1.50","mac":"aa:bb:cc:dd:ee:01","policy":""}]}\n' > "${S_STATE}/hotspot.json"
    printf 'opkg initrc /opt/etc/init.d/rc.unslung\n' > "${S_STATE}/running_config"
    printf 'xt_comment 16384 0\nxt_TPROXY 16384 0\nxt_socket 16384 0\n' > "${S_STATE}/lsmod"
    : > "${S_STATE}/ss"

    # Mock remote artifacts (aegis-ip.dat, aegis-site.dat, mihomo rule-set, xkeen.tar.gz)
    mkdir -p "${S_STATE}/remote/mihomo"
    printf 'MOCK-AEGIS-IP-DAT-V1\n' > "${S_STATE}/remote/aegis-ip.dat"
    sha256_of "${S_STATE}/remote/aegis-ip.dat" > "${S_STATE}/remote/aegis-ip.dat.sha256"
    printf 'MOCK-AEGIS-SITE-DAT-V1\n' > "${S_STATE}/remote/aegis-site.dat"
    sha256_of "${S_STATE}/remote/aegis-site.dat" > "${S_STATE}/remote/aegis-site.dat.sha256"
    printf '+.yandex.ru\n+.ya.ru\n' > "${S_STATE}/remote/mihomo/yandex-domain.txt"
    printf '77.88.0.0/18\n' > "${S_STATE}/remote/mihomo/yandex-ip.txt"

    # Mock xkeen.tar.gz containing xkeen script + _xkeen/ directory
    _tar_src="${S_STATE}/tar_src"
    mkdir -p "${_tar_src}/_xkeen"
    printf 'mock_module=1\n' > "${_tar_src}/_xkeen/01_info.sh"
    write_mock_xkeen "${_tar_src}/xkeen"
    tar -czf "${S_STATE}/remote/xkeen.tar.gz" -C "$_tar_src" xkeen _xkeen
    sha256_of "${S_STATE}/remote/xkeen.tar.gz" > "${S_STATE}/remote/xkeen.tar.gz.sha256"

    # Install init scripts + preinstalled xkeen/xray (individual tests may remove them)
    cat > "${S_OPT}/etc/init.d/rc.unslung" <<'EOF'
#!/bin/sh
exit 0
EOF
    chmod 755 "${S_OPT}/etc/init.d/rc.unslung"

    cat > "${S_OPT}/etc/init.d/S05xkeen" <<'EOF'
#!/bin/sh
start_auto="off"
init_delay="10"
start_delay="20"
name_client="xray"
proxy_dns="off"
echo "S05xkeen $*" >> "${MOCK_LOG}/s05xkeen.log"
exit 0
EOF
    chmod 755 "${S_OPT}/etc/init.d/S05xkeen"

    cat > "${S_OPT}/etc/init.d/S05crond" <<'EOF'
#!/bin/sh
echo "S05crond $*" >> "${MOCK_LOG}/s05crond.log"
exit 0
EOF
    chmod 755 "${S_OPT}/etc/init.d/S05crond"

    write_mock_xkeen "${S_OPT}/sbin/xkeen"
    write_mock_xray "${S_OPT}/sbin/xray"
    write_mock_mihomo "${S_STATE}/mock_mihomo_tpl"
    write_mock_yq "${S_STATE}/mock_yq_tpl"
    write_mock_bins
}

write_mock_xkeen() {
    _wmx="$1"
    cat > "$_wmx" <<'EOF'
#!/bin/sh
set -u
echo "FG=${XKEEN_FOREGROUND:-0} $*" >> "${MOCK_LOG}/xkeen.log"
case "${1:-}" in
    -i)
        # Auto-install mock: create requested core (xray or mihomo+yq) and S05xkeen
        _is_mh=0
        for _ia in "$@"; do
            case "$_ia" in
                cores=mihomo) _is_mh=1 ;;
            esac
        done
        if [ "$_is_mh" -eq 1 ]; then
            cp -p "${MOCK_STATE}/mock_mihomo_tpl" "${AEGIS_OPT}/sbin/mihomo"
            chmod 755 "${AEGIS_OPT}/sbin/mihomo"
            if [ "$(cat "${MOCK_STATE}/um_skip_yq" 2>/dev/null || printf 0)" != "1" ]; then
                cp -p "${MOCK_STATE}/mock_yq_tpl" "${AEGIS_OPT}/sbin/yq"
                chmod 755 "${AEGIS_OPT}/sbin/yq"
            fi
            if [ ! -f "${AEGIS_OPT}/etc/mihomo/config.yaml" ]; then
                mkdir -p "${AEGIS_OPT}/etc/mihomo"
                printf '# XKeen stub config.yaml (add_mihomo_config)\nmixed-port: 7890\n' > "${AEGIS_OPT}/etc/mihomo/config.yaml"
                chmod 644 "${AEGIS_OPT}/etc/mihomo/config.yaml"
            fi
            _init_client="mihomo"
        else
            cp -p "${MOCK_STATE}/mock_xray_tpl" "${AEGIS_OPT}/sbin/xray"
            chmod 755 "${AEGIS_OPT}/sbin/xray"
            if [ ! -f "${AEGIS_OPT}/etc/xray/configs/04_outbounds.json" ]; then
                mkdir -p "${AEGIS_OPT}/etc/xray/configs"
                printf '{"log":{"loglevel":"warning"}}\n' > "${AEGIS_OPT}/etc/xray/configs/01_log.json"
                printf '{"inbounds":[{"tag":"redirect","port":1181,"protocol":"tunnel","settings":{"allowedNetwork":"tcp","followRedirect":true}}]}\n' > "${AEGIS_OPT}/etc/xray/configs/03_inbounds.json"
                printf '// Создайте файл по ссылке\n{\n}\n' > "${AEGIS_OPT}/etc/xray/configs/04_outbounds.json"
                printf '// Создайте файл по ссылке\n{\n}\n' > "${AEGIS_OPT}/etc/xray/configs/05_routing.json"
                chmod 644 "${AEGIS_OPT}/etc/xray/configs/"*.json
            fi
            _init_client="xray"
        fi
        if [ ! -f "${AEGIS_OPT}/etc/init.d/S05xkeen" ]; then
            cat > "${AEGIS_OPT}/etc/init.d/S05xkeen" <<S05EOF
#!/bin/sh
start_auto="off"
init_delay="10"
start_delay="20"
name_client="${_init_client}"
proxy_dns="off"
echo "S05xkeen \$*" >> "\${MOCK_LOG}/s05xkeen.log"
exit 0
S05EOF
            chmod 755 "${AEGIS_OPT}/etc/init.d/S05xkeen"
        else
            sed "s/^name_client=.*/name_client=\"${_init_client}\"/" "${AEGIS_OPT}/etc/init.d/S05xkeen" > "${AEGIS_OPT}/etc/init.d/S05xkeen.tmp"
            mv -f "${AEGIS_OPT}/etc/init.d/S05xkeen.tmp" "${AEGIS_OPT}/etc/init.d/S05xkeen"
            chmod 755 "${AEGIS_OPT}/etc/init.d/S05xkeen"
        fi
        exit 0
        ;;
    -um)
        cp -p "${MOCK_STATE}/mock_mihomo_tpl" "${AEGIS_OPT}/sbin/mihomo"
        chmod 755 "${AEGIS_OPT}/sbin/mihomo"
        if [ "$(cat "${MOCK_STATE}/um_skip_yq" 2>/dev/null || printf 0)" != "1" ]; then
            cp -p "${MOCK_STATE}/mock_yq_tpl" "${AEGIS_OPT}/sbin/yq"
            chmod 755 "${AEGIS_OPT}/sbin/yq"
        fi
        if [ ! -f "${AEGIS_OPT}/etc/mihomo/config.yaml" ]; then
            mkdir -p "${AEGIS_OPT}/etc/mihomo"
            printf '# XKeen stub config.yaml (add_mihomo_config)\nmixed-port: 7890\n' > "${AEGIS_OPT}/etc/mihomo/config.yaml"
            chmod 644 "${AEGIS_OPT}/etc/mihomo/config.yaml"
        fi
        exit 0
        ;;
    -uy)
        cp -p "${MOCK_STATE}/mock_yq_tpl" "${AEGIS_OPT}/sbin/yq"
        chmod 755 "${AEGIS_OPT}/sbin/yq"
        exit 0
        ;;
    -ux)
        cp -p "${MOCK_STATE}/mock_xray_tpl" "${AEGIS_OPT}/sbin/xray"
        chmod 755 "${AEGIS_OPT}/sbin/xray"
        exit 0
        ;;
    -mihomo)
        if [ -f "${AEGIS_OPT}/etc/init.d/S05xkeen" ]; then
            sed 's/^name_client=.*/name_client="mihomo"/' "${AEGIS_OPT}/etc/init.d/S05xkeen" > "${AEGIS_OPT}/etc/init.d/S05xkeen.tmp"
            mv -f "${AEGIS_OPT}/etc/init.d/S05xkeen.tmp" "${AEGIS_OPT}/etc/init.d/S05xkeen"
            chmod 755 "${AEGIS_OPT}/etc/init.d/S05xkeen"
        fi
        exit 0
        ;;
    -xray)
        if [ -f "${AEGIS_OPT}/etc/init.d/S05xkeen" ]; then
            sed 's/^name_client=.*/name_client="xray"/' "${AEGIS_OPT}/etc/init.d/S05xkeen" > "${AEGIS_OPT}/etc/init.d/S05xkeen.tmp"
            mv -f "${AEGIS_OPT}/etc/init.d/S05xkeen.tmp" "${AEGIS_OPT}/etc/init.d/S05xkeen"
            chmod 755 "${AEGIS_OPT}/etc/init.d/S05xkeen"
        fi
        exit 0
        ;;
    -xtest)
        [ -f "${MOCK_STATE}/xtest_fail" ] && exit 1
        exit 0
        ;;
    -mtest)
        [ -f "${MOCK_STATE}/mtest_fail" ] && exit 1
        [ -s "${AEGIS_OPT}/etc/mihomo/config.yaml" ] || exit 1
        exit 0
        ;;
    -start)
        _cur_cli="xray"
        if [ -f "${AEGIS_OPT}/etc/init.d/S05xkeen" ] && grep -q 'name_client="mihomo"' "${AEGIS_OPT}/etc/init.d/S05xkeen" 2>/dev/null; then
            _cur_cli="mihomo"
        fi
        if [ "$(cat "${MOCK_STATE}/strict_already_running" 2>/dev/null || printf 0)" = "1" ]; then
            if [ "$_cur_cli" = "mihomo" ] && [ "$(cat "${MOCK_STATE}/mihomo_running" 2>/dev/null || printf 0)" = "1" ]; then
                echo "Прокси-клиент уже запущен"
                exit 0
            elif [ "$_cur_cli" = "xray" ] && [ "$(cat "${MOCK_STATE}/xray_running" 2>/dev/null || printf 0)" = "1" ]; then
                echo "Прокси-клиент уже запущен"
                exit 0
            fi
        fi
        if [ "$_cur_cli" = "mihomo" ]; then
            printf '0\n' > "${MOCK_STATE}/xray_running"
            printf '1\n' > "${MOCK_STATE}/mihomo_running"
        else
            printf '1\n' > "${MOCK_STATE}/xray_running"
            printf '0\n' > "${MOCK_STATE}/mihomo_running"
            if [ -f "${AEGIS_OPT}/etc/xray/configs/05_routing.json" ]; then
                if command -v sha256sum >/dev/null 2>&1; then
                    sha256sum "${AEGIS_OPT}/etc/xray/configs/05_routing.json" | awk '{print tolower($1)}' > "${MOCK_STATE}/loaded_routing.sha"
                else
                    shasum -a 256 "${AEGIS_OPT}/etc/xray/configs/05_routing.json" | awk '{print tolower($1)}' > "${MOCK_STATE}/loaded_routing.sha"
                fi
            fi
        fi
        mkdir -p "${AEGIS_TMP}/.xkeen"
        : > "${AEGIS_TMP}/.xkeen/ready"
        exit 0
        ;;
    -stop)
        if [ "$(cat "${MOCK_STATE}/dirty_stop" 2>/dev/null || printf 0)" = "1" ]; then
            # Simulate clean_firewall() lock contention: first stop fails leaving dirty proxy.sh & core alive!
            printf '0\n' > "${MOCK_STATE}/dirty_stop"
            exit 1
        fi
        printf '0\n' > "${MOCK_STATE}/xray_running"
        printf '0\n' > "${MOCK_STATE}/mihomo_running"
        rm -f "${AEGIS_TMP}/.xkeen/ready"
        [ -e "${AEGIS_OPT}/etc/ndm/netfilter.d/proxy.sh" ] && : > "${AEGIS_OPT}/etc/ndm/netfilter.d/proxy.sh"
        exit 0
        ;;
    -status)
        if [ "$(cat "${MOCK_STATE}/mihomo_running" 2>/dev/null || printf 0)" = "1" ]; then
            echo "XKeen запущен в режиме Hybrid на ядре Mihomo"
        elif [ "$(cat "${MOCK_STATE}/xray_running" 2>/dev/null || printf 0)" = "1" ]; then
            echo "XKeen запущен в режиме Hybrid на ядре Xray"
        else
            echo "XKeen остановлен"
        fi
        exit 0
        ;;
    -dgips)
        rm -f "${AEGIS_OPT}/etc/xkeen/ipset/"ru_exclude_ipv*.lst
        exit 0
        ;;
    -dgi)
        echo "BUG: -dgi MUST NEVER BE CALLED" >&2
        exit 99
        ;;
    -di)
        if [ -n "${2:-}" ] && [ -f "${AEGIS_OPT}/etc/init.d/S05xkeen" ]; then
            sed "s/^init_delay=.*/init_delay=\"${2}\"/" "${AEGIS_OPT}/etc/init.d/S05xkeen" > "${AEGIS_OPT}/etc/init.d/S05xkeen.tmp"
            mv -f "${AEGIS_OPT}/etc/init.d/S05xkeen.tmp" "${AEGIS_OPT}/etc/init.d/S05xkeen"
            chmod 755 "${AEGIS_OPT}/etc/init.d/S05xkeen"
        fi
        exit 0
        ;;
    -d)
        if [ -n "${2:-}" ] && [ -f "${AEGIS_OPT}/etc/init.d/S05xkeen" ]; then
            sed "s/^start_delay=.*/start_delay=\"${2}\"/" "${AEGIS_OPT}/etc/init.d/S05xkeen" > "${AEGIS_OPT}/etc/init.d/S05xkeen.tmp"
            mv -f "${AEGIS_OPT}/etc/init.d/S05xkeen.tmp" "${AEGIS_OPT}/etc/init.d/S05xkeen"
            chmod 755 "${AEGIS_OPT}/etc/init.d/S05xkeen"
        fi
        exit 0
        ;;
    -auto)
        if [ "${2:-}" = "on" ] && [ -f "${AEGIS_OPT}/etc/init.d/S05xkeen" ]; then
            sed 's/^start_auto=.*/start_auto="on"/' "${AEGIS_OPT}/etc/init.d/S05xkeen" > "${AEGIS_OPT}/etc/init.d/S05xkeen.tmp"
            mv -f "${AEGIS_OPT}/etc/init.d/S05xkeen.tmp" "${AEGIS_OPT}/etc/init.d/S05xkeen"
            chmod 755 "${AEGIS_OPT}/etc/init.d/S05xkeen"
        elif [ "${2:-}" = "off" ] && [ -f "${AEGIS_OPT}/etc/init.d/S05xkeen" ]; then
            sed 's/^start_auto=.*/start_auto="off"/' "${AEGIS_OPT}/etc/init.d/S05xkeen" > "${AEGIS_OPT}/etc/init.d/S05xkeen.tmp"
            mv -f "${AEGIS_OPT}/etc/init.d/S05xkeen.tmp" "${AEGIS_OPT}/etc/init.d/S05xkeen"
            chmod 755 "${AEGIS_OPT}/etc/init.d/S05xkeen"
        fi
        exit 0
        ;;
    *)
        exit 0
        ;;
esac
EOF
    chmod 755 "$_wmx"
}

write_mock_xray() {
    _wmr="$1"
    cat > "$_wmr" <<'EOF'
#!/bin/sh
set -u
echo "ASSET=${XRAY_LOCATION_ASSET:-} $*" >> "${MOCK_LOG}/xray.log"
case "${1:-}" in
    version)
        echo "Xray 25.3.6 (Mock)"
        exit 0
        ;;
    run)
        shift
        _test=0
        _dir=""
        while [ $# -gt 0 ]; do
            case "$1" in
                -test) _test=1 ;;
                -confdir) _dir="$2"; shift ;;
            esac
            shift
        done
        [ -n "$_dir" ] && [ -d "$_dir" ] || exit 1
        # Validate every JSON in confdir
        for _f in "$_dir"/*.json; do
            [ -e "$_f" ] || continue
            jq -e . "$_f" >/dev/null 2>&1 || exit 1
        done
        if [ "$_test" -eq 1 ]; then
            [ -f "${MOCK_STATE}/xray_test_fail" ] && exit 1
            if grep -q 'aegis-site\.dat' "$_dir"/*.json 2>/dev/null; then
                [ -n "${XRAY_LOCATION_ASSET:-}" ] && [ -f "${XRAY_LOCATION_ASSET}/aegis-site.dat" ] || exit 1
            fi
            exit 0
        fi
        # Ephemeral loopback probe daemon: optional cold-start delay, register ports in mock ss, then sleep until killed
        _delay="$(cat "${MOCK_STATE}/xray_coldstart_delay" 2>/dev/null || printf 0)"
        case "$_delay" in
            *[!0-9]*|""|0) ;;
            *) sleep "$_delay" ;;
        esac
        if [ -f "${_dir}/03_inbounds.json" ]; then
            jq -r '.inbounds[]?.port // empty' "${_dir}/03_inbounds.json" 2>/dev/null | while IFS= read -r _pp; do
                [ -n "$_pp" ] || continue
                printf 'LISTEN 0 128 127.0.0.1:%s 0.0.0.0:*\n' "$_pp" >> "${MOCK_STATE}/ss"
            done
        fi
        exec sleep 30
        ;;
esac
exit 0
EOF
    chmod 755 "$_wmr"
    cp -p "$_wmr" "${S_STATE}/mock_xray_tpl"
}

write_mock_yq_py() {
    cat > "${SANDBOX_ROOT}/mock_yq.py" <<'PYEOF'
import re
import sys
from pathlib import Path


def strip_comment(line: str) -> str:
    in_sq = False
    in_dq = False
    esc = False
    for i, ch in enumerate(line):
        if esc:
            esc = False
            continue
        if in_dq:
            if ch == "\\":
                esc = True
            elif ch == '"':
                in_dq = False
        elif in_sq:
            if ch == "'":
                in_sq = False
        else:
            if ch == '"':
                in_dq = True
            elif ch == "'":
                in_sq = True
            elif ch == "#" and (i == 0 or line[i - 1].isspace()):
                return line[:i].rstrip()
    return line.rstrip()


def split_top_level(s: str, sep: str = ","):
    parts = []
    cur = []
    depth = 0
    in_sq = False
    in_dq = False
    esc = False
    for ch in s:
        if esc:
            cur.append(ch)
            esc = False
            continue
        if in_dq:
            cur.append(ch)
            if ch == "\\":
                esc = True
            elif ch == '"':
                in_dq = False
        elif in_sq:
            cur.append(ch)
            if ch == "'":
                in_sq = False
        else:
            if ch == '"':
                in_dq = True
                cur.append(ch)
            elif ch == "'":
                in_sq = True
                cur.append(ch)
            elif ch in "[{":
                depth += 1
                cur.append(ch)
            elif ch in "]}":
                depth -= 1
                cur.append(ch)
            elif ch == sep and depth == 0:
                parts.append("".join(cur).strip())
                cur = []
            else:
                cur.append(ch)
    tail = "".join(cur).strip()
    if tail:
        parts.append(tail)
    return parts


def find_colon(s: str) -> int:
    in_sq = False
    in_dq = False
    esc = False
    depth = 0
    for i, ch in enumerate(s):
        if esc:
            esc = False
            continue
        if in_dq:
            if ch == "\\":
                esc = True
            elif ch == '"':
                in_dq = False
        elif in_sq:
            if ch == "'":
                in_sq = False
        else:
            if ch == '"':
                in_dq = True
            elif ch == "'":
                in_sq = True
            elif ch in "[{":
                depth += 1
            elif ch in "]}":
                depth -= 1
            elif ch == ":" and depth == 0:
                if i + 1 == len(s) or s[i + 1].isspace():
                    return i
    return -1


def parse_scalar(raw: str):
    v = raw.strip()
    if not v or v in ("null", "~"):
        return None
    if v == "true":
        return True
    if v == "false":
        return False
    if len(v) >= 2 and v[0] == '"' and v[-1] == '"':
        inner = v[1:-1]
        inner = inner.replace('\\"', '"').replace("\\\\", "\\").replace("\\n", "\n").replace("\\t", "\t")
        return inner
    if len(v) >= 2 and v[0] == "'" and v[-1] == "'":
        return v[1:-1].replace("''", "'")
    if v.startswith("[") and v.endswith("]"):
        inner = v[1:-1].strip()
        if not inner:
            return []
        return [parse_scalar(x) for x in split_top_level(inner, ",")]
    if v.startswith("{") and v.endswith("}"):
        inner = v[1:-1].strip()
        out = {}
        if not inner:
            return out
        for seg in split_top_level(inner, ","):
            ci = find_colon(seg)
            if ci > 0:
                k = str(parse_scalar(seg[:ci]))
                out[k] = parse_scalar(seg[ci + 1 :])
        return out
    if re.fullmatch(r"-?[0-9]+", v):
        return int(v)
    return v


def load_yaml(text: str):
    raw_lines = []
    for ln in text.splitlines():
        clean = strip_comment(ln.rstrip("\r"))
        if not clean.strip():
            continue
        indent = len(clean) - len(clean.lstrip(" "))
        raw_lines.append((indent, clean[indent:]))

    n = len(raw_lines)

    def parse_block(idx: int, min_indent: int):
        if idx >= n or raw_lines[idx][0] < min_indent:
            return None, idx
        base_indent, first = raw_lines[idx]
        if first == "-" or first.startswith("- "):
            arr = []
            while idx < n and raw_lines[idx][0] == base_indent:
                cur = raw_lines[idx][1]
                if not (cur == "-" or cur.startswith("- ")):
                    break
                rest = cur[1:].lstrip(" ")
                idx += 1
                if not rest:
                    val, idx = parse_block(idx, base_indent + 1)
                    arr.append(val)
                    continue
                ci = find_colon(rest)
                if ci > 0 and not rest.startswith("{") and not rest.startswith("["):
                    item = {}
                    k = str(parse_scalar(rest[:ci]))
                    v_str = rest[ci + 1 :].strip()
                    if v_str:
                        item[k] = parse_scalar(v_str)
                    else:
                        item[k], idx = parse_block(idx, base_indent + 2)
                    while idx < n and raw_lines[idx][0] > base_indent:
                        sub_ind, sub_txt = raw_lines[idx]
                        sci = find_colon(sub_txt)
                        if sci <= 0:
                            break
                        sk = str(parse_scalar(sub_txt[:sci]))
                        sv = sub_txt[sci + 1 :].strip()
                        idx += 1
                        if sv:
                            item[sk] = parse_scalar(sv)
                        else:
                            item[sk], idx = parse_block(idx, sub_ind + 1)
                    arr.append(item)
                else:
                    arr.append(parse_scalar(rest))
            return arr, idx

        obj = {}
        while idx < n and raw_lines[idx][0] == base_indent:
            cur = raw_lines[idx][1]
            ci = find_colon(cur)
            if ci <= 0:
                break
            k = str(parse_scalar(cur[:ci]))
            v_str = cur[ci + 1 :].strip()
            idx += 1
            if v_str:
                obj[k] = parse_scalar(v_str)
            else:
                if idx < n and raw_lines[idx][0] > base_indent:
                    obj[k], idx = parse_block(idx, raw_lines[idx][0])
                else:
                    obj[k] = None
        return obj, idx

    doc, _ = parse_block(0, 0)
    return doc if isinstance(doc, dict) else {}


def fmt_scalar(v) -> str:
    if v is None:
        return "null"
    if isinstance(v, bool):
        return "true" if v else "false"
    if isinstance(v, int):
        return str(v)
    s = str(v)
    esc = s.replace("\\", "\\\\").replace('"', '\\"').replace("\n", "\\n")
    return f'"{esc}"'


def dump_yaml(val, indent: int = 0) -> str:
    pad = " " * indent
    if isinstance(val, dict):
        if not val:
            return pad + "{}"
        out = []
        for k, v in val.items():
            ks = str(k)
            if not re.fullmatch(r"[A-Za-z0-9._-]+", ks):
                ks = fmt_scalar(ks)
            if isinstance(v, dict) and v:
                out.append(f"{pad}{ks}:")
                out.append(dump_yaml(v, indent + 2))
            elif isinstance(v, list) and v:
                out.append(f"{pad}{ks}:")
                out.append(dump_yaml(v, indent + 2))
            elif isinstance(v, dict):
                out.append(f"{pad}{ks}: {{}}")
            elif isinstance(v, list):
                out.append(f"{pad}{ks}: []")
            else:
                out.append(f"{pad}{ks}: {fmt_scalar(v)}")
        return "\n".join(out)
    if isinstance(val, list):
        if not val:
            return pad + "[]"
        out = []
        for item in val:
            if isinstance(item, dict) and item:
                items = list(item.items())
                k0, v0 = items[0]
                k0s = str(k0) if re.fullmatch(r"[A-Za-z0-9._-]+", str(k0)) else fmt_scalar(str(k0))
                if isinstance(v0, (dict, list)) and v0:
                    out.append(f"{pad}- {k0s}:")
                    out.append(dump_yaml(v0, indent + 4))
                else:
                    out.append(f"{pad}- {k0s}: {fmt_scalar(v0)}")
                for rk, rv in items[1:]:
                    rks = str(rk) if re.fullmatch(r"[A-Za-z0-9._-]+", str(rk)) else fmt_scalar(str(rk))
                    if isinstance(rv, (dict, list)) and rv:
                        out.append(f"{pad}  {rks}:")
                        out.append(dump_yaml(rv, indent + 4))
                    else:
                        out.append(f"{pad}  {rks}: {fmt_scalar(rv)}")
            else:
                out.append(f"{pad}- {fmt_scalar(item)}")
        return "\n".join(out)
    return pad + fmt_scalar(val)


def main():
    args = sys.argv[1:]
    if not args or args[0] in ("--version", "-V"):
        print("yq (https://github.com/mikefarah/yq/) version v4.44.3")
        return 0
    pos = []
    i = 0
    saw_eval = False
    while i < len(args):
        a = args[i]
        if a == "eval" and not saw_eval and not pos:
            saw_eval = True
            i += 1
            continue
        if a.startswith("-"):
            print(f"mock_yq: unsupported flag for mikefarah yq v4: {a}", file=sys.stderr)
            return 1
        pos.append(a)
        i += 1
    if not saw_eval or len(pos) != 2:
        print("mock_yq: expected `yq eval <expr> <file>`", file=sys.stderr)
        return 1
    expr, fpath = pos[0], pos[1]
    if re.search(r"(\]\?|\)\?|\?\s*[\.\|])", expr):
        print(f"mock_yq: unsupported jq-only '?' syntax for mikefarah yq v4: {expr}", file=sys.stderr)
        return 1
    data = load_yaml(Path(fpath).read_text(encoding="utf-8"))

    # 1. Extract HTTP rule-providers (path \t url)
    if "rule-providers" in expr and "to_entries" in expr:
        rps = data.get("rule-providers") or {}
        if isinstance(rps, dict):
            for _name, rp in rps.items():
                if isinstance(rp, dict) and rp.get("type") == "http":
                    p = "" if rp.get("path") is None else str(rp.get("path"))
                    u = "" if rp.get("url") is None else str(rp.get("url"))
                    print(f"{p}\t{u}")
        return 0

    # 2. Probe config sanitization rewrite
    if "del(" in expr and "mixed-port" in expr:
        m = re.search(r'\.\["mixed-port"\]\s*=\s*([0-9]+)', expr)
        if not m:
            print("mock_yq: missing mixed-port assignment", file=sys.stderr)
            return 1
        mport = int(m.group(1))
        del_m = re.search(r"del\(([^)]*)\)", expr)
        del_body = del_m.group(1) if del_m else ""
        for dk in (
            "tproxy-port",
            "redir-port",
            "port",
            "socks-port",
            "listeners",
            "tun",
            "routing-mark",
            "external-controller",
        ):
            data.pop(dk, None)
        if '.["rule-providers"]' in del_body or ".rule-providers" in del_body:
            data.pop("rule-providers", None)
        if re.search(r'(?:^|[,\s])\.(?:\["dns"\]|dns)(?:$|[,\s])', del_body):
            data.pop("dns", None)
        data["mixed-port"] = mport
        data["bind-address"] = "127.0.0.1"
        data["allow-lan"] = False
        dns_obj = data.get("dns")
        if not isinstance(dns_obj, dict):
            dns_obj = {}
            data["dns"] = dns_obj
        dns_obj["enable"] = False
        data["rules"] = ["MATCH,PROXY"]
        print(dump_yaml(data))
        return 0

    # 3. Diag secret extraction from .proxies[]
    if ".proxies" in expr and "public-key" in expr:
        proxies = data.get("proxies") or []
        if isinstance(proxies, list):
            for p in proxies:
                if not isinstance(p, dict):
                    continue
                vals = [
                    p.get("server"),
                    p.get("uuid"),
                    p.get("password"),
                    p.get("username"),
                    p.get("servername"),
                    p.get("sni"),
                    (p.get("reality-opts") or {}).get("public-key") if isinstance(p.get("reality-opts"), dict) else None,
                    (p.get("reality-opts") or {}).get("short-id") if isinstance(p.get("reality-opts"), dict) else None,
                    (p.get("ws-opts") or {}).get("path") if isinstance(p.get("ws-opts"), dict) else None,
                    ((p.get("ws-opts") or {}).get("headers") or {}).get("Host") if isinstance(p.get("ws-opts"), dict) and isinstance((p.get("ws-opts") or {}).get("headers"), dict) else None,
                    (p.get("grpc-opts") or {}).get("grpc-service-name") if isinstance(p.get("grpc-opts"), dict) else None,
                    (p.get("h2-opts") or {}).get("path") if isinstance(p.get("h2-opts"), dict) else None,
                    p.get("obfs-password"),
                    p.get("auth-str"),
                    p.get("fingerprint"),
                ]
                for nested_list in (
                    (p.get("h2-opts") or {}).get("host") if isinstance(p.get("h2-opts"), dict) else None,
                    (p.get("http-opts") or {}).get("path") if isinstance(p.get("http-opts"), dict) else None,
                    ((p.get("http-opts") or {}).get("headers") or {}).get("Host") if isinstance(p.get("http-opts"), dict) and isinstance((p.get("http-opts") or {}).get("headers"), dict) else None,
                ):
                    if isinstance(nested_list, list):
                        vals.extend(nested_list)
                for v in vals:
                    if v is not None and v != "":
                        print(str(v))
        return 0

    # 4. Diag secret extraction from proxy-providers[].url
    if "proxy-providers" in expr and ".value.url" in expr:
        pps = data.get("proxy-providers") or {}
        if isinstance(pps, dict):
            for _name, pp in pps.items():
                if isinstance(pp, dict) and pp.get("url"):
                    print(str(pp["url"]))
        return 0

    print(f"mock_yq: unsupported expression: {expr}", file=sys.stderr)
    return 1


if __name__ == "__main__":
    sys.exit(main())
PYEOF
}

write_mock_yq() {
    _wmy="$1"
    [ -f "${SANDBOX_ROOT}/mock_yq.py" ] || write_mock_yq_py
    cat > "$_wmy" <<EOF
#!/bin/sh
exec python3 "${SANDBOX_ROOT}/mock_yq.py" "\$@"
EOF
    chmod 755 "$_wmy"
}

write_mock_mihomo() {
    _wmm="$1"
    cat > "$_wmm" <<'EOF'
#!/bin/sh
set -u
echo "HOME=${CLASH_HOME_DIR:-} CERT=${SSL_CERT_FILE:-} $*" >> "${MOCK_LOG}/mihomo.log"
case "${1:-}" in
    -v)
        echo "Mihomo Meta v1.19.12 linux arm64 (Mock)"
        exit 0
        ;;
esac
_test=0
_dir="${CLASH_HOME_DIR:-}"
_cfg=""
while [ $# -gt 0 ]; do
    case "$1" in
        -t) _test=1 ;;
        -d) _dir="$2"; shift ;;
        -f) _cfg="$2"; shift ;;
    esac
    shift
done
[ -n "$_cfg" ] || _cfg="${_dir}/config.yaml"
[ -s "$_cfg" ] || exit 1
grep -Eq '^(proxies|proxy-providers):' "$_cfg" 2>/dev/null || exit 1

# Mirror real Mihomo Meta v1.19.x parse validation: any rule-set: reference
# (including under dns.nameserver-policy even with dns.enable: false) fails
# when top-level rule-providers: is absent.
if grep -q 'rule-set:' "$_cfg" 2>/dev/null && ! grep -Eq '^rule-providers:' "$_cfg" 2>/dev/null; then
    echo 'level=fatal msg="Parse config error: not found rule-set (rule-providers missing)"' >&2
    exit 1
fi

if [ "$_test" -eq 1 ]; then
    [ -f "${MOCK_STATE}/mihomo_test_fail" ] && exit 1
    exit 0
fi

# Probe daemon mode: snapshot sanitized probe config for test assertions, bind mixed-port in mock ss, sleep until killed
cp -p "$_cfg" "${MOCK_LOG}/mihomo_probe_config.yaml"
if [ -f "${MOCK_STATE}/seed_probe_provider" ] && [ -n "$_dir" ]; then
    mkdir -p "${_dir}/proxies"
    cp -p "${MOCK_STATE}/seed_probe_provider" "${_dir}/proxies/probe-sub.yaml"
    chmod 644 "${_dir}/proxies/probe-sub.yaml"
fi
_mport="$(sed -n 's/^mixed-port:[[:space:]]*\([0-9][0-9]*\).*/\1/p' "$_cfg" | head -n 1)"
if [ -n "$_mport" ]; then
    printf 'LISTEN 0 128 127.0.0.1:%s 0.0.0.0:*\n' "$_mport" >> "${MOCK_STATE}/ss"
fi
exec sleep 30
EOF
    chmod 755 "$_wmm"
}

write_mock_bins() {
    # opkg inside $S_OPT/bin/opkg
    cat > "${S_OPT}/bin/opkg" <<'EOF'
#!/bin/sh
echo "opkg $*" >> "${MOCK_LOG}/opkg.log"
case "${1:-}" in
    print-architecture)
        echo "arch all 1"
        echo "arch aarch64-3.10 10"
        ;;
    update|install)
        exit 0
        ;;
esac
exit 0
EOF
    chmod 755 "${S_OPT}/bin/opkg"

    # ndmc mock
    cat > "${S_BIN}/ndmc" <<'EOF'
#!/bin/sh
set -eu
_cmd=""
while [ $# -gt 0 ]; do
    case "$1" in
        -c) _cmd="$2"; shift ;;
    esac
    shift
done
echo "LD=${LD_LIBRARY_PATH:-} CMD=${_cmd}" >> "${MOCK_LOG}/ndmc.log"

case "$_cmd" in
    "show version")
        _rel="$(cat "${MOCK_STATE}/ndms_release")"
        printf 'model: Netcraze Ultra\nrelease: %s\n' "$_rel"
        ;;
    "authentication token generate XKeen")
        _tok="$(cat "${MOCK_STATE}/expected_rci_token")"
        printf 'token:\n    value: %s\n' "$_tok"
        ;;
    "show running-config")
        cat "${MOCK_STATE}/running_config"
        ;;
    "ip policy Policy"*" description "*)
        _pid="$(printf '%s' "$_cmd" | awk '{print $3}')"
        _desc="$(printf '%s' "$_cmd" | awk '{print $5}')"
        jq --arg id "$_pid" --arg d "$_desc" \
            '.[$id] = ((.[$id] // {}) + {id:$id, description:$d, mark:"ffffd01", table:44})' \
            "${MOCK_STATE}/policies.json" > "${MOCK_STATE}/policies.json.tmp"
        mv -f "${MOCK_STATE}/policies.json.tmp" "${MOCK_STATE}/policies.json"
        printf 'Network::Policy: "%s" description set.\n' "$_pid"
        ;;
    "ip policy Policy"*" permit global "*)
        _pid="$(printf '%s' "$_cmd" | awk '{print $3}')"
        printf 'Network::Policy: "%s" permit global ok.\n' "$_pid"
        ;;
    "ip policy Policy"*)
        _pid="$(printf '%s' "$_cmd" | awk '{print $3}')"
        jq --arg id "$_pid" \
            '.[$id] = ((.[$id] // {}) + {id:$id, mark:"ffffd01", table:44})' \
            "${MOCK_STATE}/policies.json" > "${MOCK_STATE}/policies.json.tmp"
        mv -f "${MOCK_STATE}/policies.json.tmp" "${MOCK_STATE}/policies.json"
        printf 'Network::Policy: "%s" created.\n' "$_pid"
        ;;
    "no ip policy Policy"*)
        _pid="$(printf '%s' "$_cmd" | awk '{print $4}')"
        jq --arg id "$_pid" 'del(.[$id])' "${MOCK_STATE}/policies.json" > "${MOCK_STATE}/policies.json.tmp"
        mv -f "${MOCK_STATE}/policies.json.tmp" "${MOCK_STATE}/policies.json"
        printf 'Network::Policy: "%s" deleted.\n' "$_pid"
        ;;
    "known host "*)
        printf 'Core::KnownHosts: host registered.\n'
        ;;
    "ip hotspot host "*" permit")
        printf 'Hotspot::Manager: permit applied.\n'
        ;;
    "ip hotspot host "*" policy "*)
        _mac="$(printf '%s' "$_cmd" | awk '{print $4}')"
        _pid="$(printf '%s' "$_cmd" | awk '{print $6}')"
        jq --arg mac "$_mac" --arg pid "$_pid" \
            '.host |= map(if (.mac | ascii_downcase) == ($mac | ascii_downcase) then .policy = $pid else . end)' \
            "${MOCK_STATE}/hotspot.json" > "${MOCK_STATE}/hotspot.json.tmp"
        mv -f "${MOCK_STATE}/hotspot.json.tmp" "${MOCK_STATE}/hotspot.json"
        printf 'Hotspot::Manager: host %s policy %s set.\n' "$_mac" "$_pid"
        ;;
    "system configuration save")
        printf 'Core::ConfigurationSaver: Saving configuration...\n'
        ;;
    *)
        printf 'OK\n'
        ;;
esac
EOF
    chmod 755 "${S_BIN}/ndmc"

    # curl mock (logs exact argv to verify zero X-Ndma-Tkn leakage)
    cat > "${S_BIN}/curl" <<'EOF'
#!/bin/sh
set -u
printf 'ARGV:' >> "${MOCK_LOG}/curl_argv.log"
for _a in "$@"; do
    printf ' [%s]' "$_a" >> "${MOCK_LOG}/curl_argv.log"
done
printf '\n' >> "${MOCK_LOG}/curl_argv.log"

_kfile=""
_ofile=""
_wfmt=""
_socks=""
_noproxy=""
_url=""
while [ $# -gt 0 ]; do
    case "$1" in
        -K) _kfile="$2"; shift ;;
        -o) _ofile="$2"; shift ;;
        -w) _wfmt="$2"; shift ;;
        --socks5-hostname) _socks="$2"; shift ;;
        --socks5-hostname=*) _socks="${1#*=}" ;;
        --noproxy) _noproxy="$2"; shift ;;
        --noproxy=*) _noproxy="${1#*=}" ;;
        --proto|--tlsv1.2|--connect-timeout|--max-time|--retry|--retry-delay|-H)
            case "$1" in
                --tlsv1.2) ;;
                *) shift ;;
            esac
            ;;
        -*) ;;
        http://*|https://*) _url="$1" ;;
    esac
    shift
done

# Hard regression guard (HW-5): in real libcurl, --noproxy '*' bypasses --socks5-hostname
if [ -n "$_socks" ] && [ "$_noproxy" = "*" ]; then
    echo "MOCK_CURL_GUARD: --noproxy '*' MUST NOT be combined with --socks5-hostname (bypasses proxy in real libcurl)" >&2
    exit 99
fi

write_body() {
    if [ -n "$_ofile" ]; then
        printf '%s' "$1" > "$_ofile"
    else
        printf '%s' "$1"
    fi
}

write_file() {
    if [ -n "$_ofile" ]; then
        cp -p "$1" "$_ofile"
    else
        cat "$1"
    fi
}

# Handle SOCKS5 key probe URLs
if [ -n "$_socks" ]; then
    _sport="${_socks##*:}"
    if [ "$(cat "${MOCK_STATE}/require_ss_listen" 2>/dev/null || printf 0)" = "1" ]; then
        if ! grep -Eq "[:.]${_sport}([[:space:]]|$)" "${MOCK_STATE}/ss" 2>/dev/null; then
            exit 7
        fi
    fi
    if [ "$(cat "${MOCK_STATE}/probe_fail" 2>/dev/null || printf 0)" = "1" ]; then
        exit 28
    fi
    if [ -f "${MOCK_STATE}/probe_fail_ports" ] && grep -Fx "$_sport" "${MOCK_STATE}/probe_fail_ports" >/dev/null 2>&1; then
        exit 28
    fi
    if [ "$_url" = "https://ipv4.icanhazip.com" ]; then
        write_body "198.51.100.42
"
        exit 0
    fi
    _pip="198.51.100.42"
    if [ -f "${MOCK_STATE}/probe_ip_${_sport}" ]; then
        _pip="$(cat "${MOCK_STATE}/probe_ip_${_sport}" | tr -d '\r\n ')"
    elif [ -f "${MOCK_STATE}/probe_ip_all" ]; then
        _pip="$(cat "${MOCK_STATE}/probe_ip_all" | tr -d '\r\n ')"
    fi
    write_body "fl=mock
ip=${_pip}
warp=off
"
    exit 0
fi

# Handle RCI endpoints
case "$_url" in
    http://127.0.0.1:79/rci/*)
        _req_tok="$(cat "${MOCK_STATE}/require_rci_token" 2>/dev/null || printf 0)"
        _exp_tok="$(cat "${MOCK_STATE}/expected_rci_token" 2>/dev/null || true)"
        _got_tok=""
        if [ -n "$_kfile" ] && [ -r "$_kfile" ]; then
            _got_tok="$(sed -n 's/^header = "X-Ndma-Tkn: \(.*\)"$/\1/p' "$_kfile" | head -n 1)"
        fi
        if [ "$_req_tok" = "1" ] && [ "$_got_tok" != "$_exp_tok" ]; then
            write_body '{"error":"unauthorized"}'
            [ -n "$_wfmt" ] && printf '401'
            exit 0
        fi
        case "$_url" in
            */rci/show/version)
                _rel="$(cat "${MOCK_STATE}/ndms_release")"
                write_body "{\"model\":\"Netcraze Ultra\",\"release\":\"${_rel}\"}"
                ;;
            */rci/show/ip/policy)
                write_file "${MOCK_STATE}/policies.json"
                ;;
            */rci/show/interface)
                write_file "${MOCK_STATE}/interfaces.json"
                ;;
            */rci/show/ip/hotspot)
                write_file "${MOCK_STATE}/hotspot.json"
                ;;
            */rci/ip/http/ssl)
                write_body '{"port":443}'
                ;;
            *)
                write_body '{}'
                ;;
        esac
        [ -n "$_wfmt" ] && printf '200'
        exit 0
        ;;
    https://ipv4.icanhazip.com)
        write_body "203.0.113.1
"
        exit 0
        ;;
    https://mock.aegis.test/xray/aegis-ip.dat.sha256)
        write_file "${MOCK_STATE}/remote/aegis-ip.dat.sha256"
        exit 0
        ;;
    https://mock.aegis.test/xray/aegis-ip.dat)
        write_file "${MOCK_STATE}/remote/aegis-ip.dat"
        exit 0
        ;;
    https://mock.aegis.test/xray/aegis-site.dat.sha256)
        write_file "${MOCK_STATE}/remote/aegis-site.dat.sha256"
        exit 0
        ;;
    https://mock.aegis.test/xray/aegis-site.dat)
        write_file "${MOCK_STATE}/remote/aegis-site.dat"
        exit 0
        ;;
    https://mock.github.test/xkeen/latest)
        _sha="$(cat "${MOCK_STATE}/remote/xkeen.tar.gz.sha256")"
        write_body "{\"tag_name\":\"v2.3.5\",\"assets\":[{\"name\":\"xkeen.tar.gz\",\"browser_download_url\":\"https://mock.github.test/xkeen/xkeen.tar.gz\",\"digest\":\"sha256:${_sha}\"},{\"name\":\"xkeen.tar.gz.sha256\",\"browser_download_url\":\"https://mock.github.test/xkeen/xkeen.tar.gz.sha256\"}]}"
        exit 0
        ;;
    https://mock.github.test/xkeen/xkeen.tar.gz.sha256)
        write_file "${MOCK_STATE}/remote/xkeen.tar.gz.sha256"
        exit 0
        ;;
    https://mock.github.test/xkeen/xkeen.tar.gz)
        write_file "${MOCK_STATE}/remote/xkeen.tar.gz"
        exit 0
        ;;
    https://mock.github.test/xray/latest)
        write_body '{"tag_name":"v25.3.6"}'
        exit 0
        ;;
    https://mock.github.test/mihomo/latest)
        write_body '{"tag_name":"v1.19.12"}'
        exit 0
        ;;
    https://mock.aegis.test/mihomo/*)
        _mrel="${_url#https://mock.aegis.test/mihomo/}"
        if [ -f "${MOCK_STATE}/remote/mihomo/${_mrel}" ]; then
            write_file "${MOCK_STATE}/remote/mihomo/${_mrel}"
            exit 0
        fi
        exit 22
        ;;
    *)
        exit 22
        ;;
esac
EOF
    chmod 755 "${S_BIN}/curl"

    # ip mock
    cat > "${S_BIN}/ip" <<'EOF'
#!/bin/sh
echo "ip $*" >> "${MOCK_LOG}/ip.log"
case "$*" in
    "-4 route show table main default")
        echo "default via 100.64.0.1 dev eth3"
        ;;
    "-4 route show table 111")
        echo "local default dev lo scope host"
        ;;
    "-4 route show table "*)
        cat "${MOCK_STATE}/policy_route"
        ;;
    "-4 rule show")
        echo "100: from all fwmark 0x111 lookup 111"
        ;;
    "-6 rule show")
        echo "100: from all fwmark 0x111 lookup 111"
        ;;
    "neigh show"*)
        if [ -f "${MOCK_STATE}/neigh" ]; then
            if [ $# -ge 3 ]; then
                awk -v ip="$3" 'tolower($1)==tolower(ip)' "${MOCK_STATE}/neigh"
            else
                cat "${MOCK_STATE}/neigh"
            fi
        fi
        ;;
esac
exit 0
EOF
    chmod 755 "${S_BIN}/ip"

    # iptables & ip6tables mocks
    cat > "${S_BIN}/iptables" <<'EOF'
#!/bin/sh
echo "-A PREROUTING -m conntrack ! --ctstate INVALID -m mark --mark 0xffffd01 -m comment --comment xkeen_rule -j xkeen"
exit 0
EOF
    chmod 755 "${S_BIN}/iptables"
    cp -p "${S_BIN}/iptables" "${S_BIN}/ip6tables"

    # ipset mock
    cat > "${S_BIN}/ipset" <<'EOF'
#!/bin/sh
echo "aegis_dummy"
exit 0
EOF
    chmod 755 "${S_BIN}/ipset"

    # lsmod mock
    cat > "${S_BIN}/lsmod" <<'EOF'
#!/bin/sh
cat "${MOCK_STATE}/lsmod"
exit 0
EOF
    chmod 755 "${S_BIN}/lsmod"

    # insmod mock
    cat > "${S_BIN}/insmod" <<'EOF'
#!/bin/sh
echo "insmod $*" >> "${MOCK_LOG}/insmod.log"
exit 0
EOF
    chmod 755 "${S_BIN}/insmod"

    # ss mock
    cat > "${S_BIN}/ss" <<'EOF'
#!/bin/sh
cat "${MOCK_STATE}/ss"
exit 0
EOF
    chmod 755 "${S_BIN}/ss"

    # pidof mock
    cat > "${S_BIN}/pidof" <<'EOF'
#!/bin/sh
if [ "${1:-}" = "xray" ] && [ "$(cat "${MOCK_STATE}/xray_running" 2>/dev/null || printf 0)" = "1" ]; then
    echo "42424"
    exit 0
fi
if [ "${1:-}" = "mihomo" ] && [ "$(cat "${MOCK_STATE}/mihomo_running" 2>/dev/null || printf 0)" = "1" ]; then
    echo "43434"
    exit 0
fi
exit 1
EOF
    chmod 755 "${S_BIN}/pidof"

    # killall mock
    cat > "${S_BIN}/killall" <<'EOF'
#!/bin/sh
echo "killall $*" >> "${MOCK_LOG}/killall.log"
for _ka in "$@"; do
    case "$_ka" in
        xray) printf '0\n' > "${MOCK_STATE}/xray_running" ;;
        mihomo) printf '0\n' > "${MOCK_STATE}/mihomo_running" ;;
    esac
done
exit 0
EOF
    chmod 755 "${S_BIN}/killall"

    # df mock (POSIX -Pk output: 500 MB free everywhere)
    cat > "${S_BIN}/df" <<'EOF'
#!/bin/sh
printf 'Filesystem 1024-blocks Used Available Capacity Mounted on\n'
printf '/dev/mock 1048576 524288 524288 50%% /mock\n'
exit 0
EOF
    chmod 755 "${S_BIN}/df"
}

run_setup() {
    PATH="${S_BIN}:${PATH}" \
    MOCK_STATE="$S_STATE" \
    MOCK_LOG="$S_LOG" \
    AEGIS_OPT="$S_OPT" \
    AEGIS_TMP="$S_TMP" \
    AEGIS_NDMC="${S_BIN}/ndmc" \
    AEGIS_RCI_BASE="http://127.0.0.1:79" \
    AEGIS_PROC_MEMINFO="${S_PROC}/meminfo" \
    AEGIS_PROC_MOUNTS="${S_PROC}/mounts" \
    AEGIS_KERNEL_RELEASE_FILE="${S_PROC}/osrelease" \
    AEGIS_PROC_NET_DIR="${S_PROC}/net" \
    AEGIS_SYS_MOD_ROOT="$S_SYS" \
    AEGIS_SKIP_UID_CHECK=1 \
    AEGIS_XKEEN_RELEASE_API="https://mock.github.test/xkeen/latest" \
    AEGIS_XRAY_RELEASE_API="https://mock.github.test/xray/latest" \
    AEGIS_MIHOMO_RELEASE_API="https://mock.github.test/mihomo/latest" \
    SSH_CLIENT="${TEST_SSH_CLIENT:-192.168.1.50 54321 222}" \
    sh "$SETUP_SCRIPT" "$@"
}

# ===========================================================================
# Scenario 1: Strict POSIX syntax validation (sh -n & bash --posix -n)
# ===========================================================================
sh -n "$SETUP_SCRIPT" || fail "sh -n failed on $SETUP_SCRIPT"
bash --posix -n "$SETUP_SCRIPT" || fail "bash --posix -n failed on $SETUP_SCRIPT"
if command -v shellcheck >/dev/null 2>&1; then
    shellcheck -s sh "$SETUP_SCRIPT" || fail "shellcheck -s sh failed on $SETUP_SCRIPT"
fi
pass "Scenario 1: sh -n, bash --posix -n, and shellcheck -s sh passed"

# ===========================================================================
# Scenario 2: Blocked NDMS 5.1.9 hard-fail (0 router changes)
# ===========================================================================
setup_sandbox "s2_ndms_519"
printf '5.1.9\n' > "${S_STATE}/ndms_release"
printf '0\n' > "${S_STATE}/require_rci_token"
make_payload_json "${CASE_DIR}/p.json" "device" "hybrid" 0
make_bundle "${CASE_DIR}/p.json" "${CASE_DIR}/b.aegis" "V1"

_rc=0
run_setup --lazy --two-phase --stage1 --bundle "${CASE_DIR}/b.aegis" >"${CASE_DIR}/out" 2>"${CASE_DIR}/err" || _rc=$?
[ "$_rc" -ne 0 ] || fail "Scenario 2: expected non-zero exit on NDMS 5.1.9"
assert_file_contains "${CASE_DIR}/err" "5.1.9" "Scenario 2: error should mention 5.1.9"
[ ! -f "${S_OPT}/etc/xkeen/xkeen.json" ] || fail "Scenario 2: xkeen.json must not be created"
[ ! -f "${S_OPT}/etc/xray/configs/04_outbounds.json" ] || fail "Scenario 2: configs must not be written"
[ ! -f "${S_LOG}/xkeen.log" ] || fail "Scenario 2: xkeen must not be invoked"

# Also verify blocked NDMS 4.3.10
printf '4.3.10\n' > "${S_STATE}/ndms_release"
_rc=0
run_setup --lazy --two-phase --stage1 --bundle "${CASE_DIR}/b.aegis" >"${CASE_DIR}/out4310" 2>"${CASE_DIR}/err4310" || _rc=$?
[ "$_rc" -ne 0 ] || fail "Scenario 2: expected non-zero exit on NDMS 4.3.10"
assert_file_contains "${CASE_DIR}/err4310" "4.3.10" "Scenario 2: error should mention 4.3.10"
[ ! -f "${S_LOG}/xkeen.log" ] || fail "Scenario 2: xkeen must not be invoked on 4.3.10"
pass "Scenario 2: Blocked NDMS 5.1.9 & 4.3.10 hard-failed with 0 changes"

# ===========================================================================
# Scenario 3: Missing xt_comment.ko hard-fail (0 router changes)
# ===========================================================================
setup_sandbox "s3_no_xt_comment"
rm -f "${S_SYS}/lib/modules/4.9-ndm-5/xt_comment.ko"
printf 'socket\nmultiport\ndscp\n' > "${S_PROC}/net/ip_tables_matches"
printf 'xt_TPROXY 16384 0\nxt_socket 16384 0\n' > "${S_STATE}/lsmod"
make_payload_json "${CASE_DIR}/p.json" "device" "hybrid" 0
make_bundle "${CASE_DIR}/p.json" "${CASE_DIR}/b.aegis" "V1"

_rc=0
run_setup --lazy --two-phase --stage1 --bundle "${CASE_DIR}/b.aegis" >"${CASE_DIR}/out" 2>"${CASE_DIR}/err" || _rc=$?
[ "$_rc" -ne 0 ] || fail "Scenario 3: expected non-zero exit when xt_comment.ko is missing"
assert_file_contains "${CASE_DIR}/err" "xt_comment.ko" "Scenario 3: error should mention xt_comment.ko"
assert_file_contains "${CASE_DIR}/err" "Netfilter" "Scenario 3: error should mention Netfilter Web UI instructions"
[ ! -f "${S_OPT}/etc/xray/configs/04_outbounds.json" ] || fail "Scenario 3: configs must not be written"
[ ! -f "${S_LOG}/xkeen.log" ] || fail "Scenario 3: xkeen must not be invoked"
pass "Scenario 3: Missing xt_comment.ko hard-failed with 0 changes"

# ===========================================================================
# Scenario 4: 1-byte tampered #AEGIS1: bundle hard-fail + raw-shell safety
# ===========================================================================
setup_sandbox "s4_tamper_and_shellsafe"
make_payload_json "${CASE_DIR}/p.json" "device" "hybrid" 0
make_bundle "${CASE_DIR}/p.json" "${CASE_DIR}/b_ok.aegis" "V1+GZ"

# Flip 1 byte in first base64 body line (line 2)
awk 'NR==2 { c=substr($0,10,1); r=(c=="A"?"B":"A"); print substr($0,1,9) r substr($0,11); next } { print }' \
    "${CASE_DIR}/b_ok.aegis" > "${CASE_DIR}/b_bad.aegis"

_rc=0
run_setup --lazy --two-phase --stage1 --bundle "${CASE_DIR}/b_bad.aegis" >"${CASE_DIR}/out" 2>"${CASE_DIR}/err" || _rc=$?
[ "$_rc" -ne 0 ] || fail "Scenario 4a: tampered bundle must fail"
assert_file_contains "${CASE_DIR}/err" "SHA-256" "Scenario 4a: error should mention SHA-256 mismatch"
[ ! -f "${S_OPT}/etc/xray/configs/04_outbounds.json" ] || fail "Scenario 4a: no files may be written on tampered bundle"
[ ! -f "${S_LOG}/xkeen.log" ] || fail "Scenario 4a: xkeen must not be called on tampered bundle"

# Raw-shell comment safety: executing #AEGIS1: lines via sh -c runs 0 commands
_raw_out="$(sh -c "$(cat "${CASE_DIR}/b_ok.aegis")" 2>&1)"
assert_eq "$_raw_out" "" "Scenario 4b: raw sh -c execution of #AEGIS1: bundle must produce 0 output / 0 commands"

# Strict filename whitelist: reject path traversal / unknown filename
jq '.files["../evil.json"] = "{}"' "${CASE_DIR}/p.json" > "${CASE_DIR}/p_evil.json"
make_bundle "${CASE_DIR}/p_evil.json" "${CASE_DIR}/b_evil.aegis" "V1"
_rc=0
run_setup --lazy --two-phase --stage1 --bundle "${CASE_DIR}/b_evil.aegis" >"${CASE_DIR}/out_evil" 2>"${CASE_DIR}/err_evil" || _rc=$?
[ "$_rc" -ne 0 ] || fail "Scenario 4c: path traversal filename must be rejected"
[ ! -f "${S_LOG}/xkeen.log" ] || fail "Scenario 4c: xkeen must not be called on rejected filename"
pass "Scenario 4: 1-byte tampered V1+GZ bundle rejected, path traversal blocked, #AEGIS1: raw-shell safe"

# ===========================================================================
# Scenario 5: Dead VLESS key probe aborts BEFORE touching live configs or xkeen
# ===========================================================================
setup_sandbox "s5_dead_key_probe"
printf '1\n' > "${S_STATE}/probe_fail"
printf '{"sentinel":"original-live-config"}\n' > "${S_OPT}/etc/xray/configs/04_outbounds.json"
chmod 600 "${S_OPT}/etc/xray/configs/04_outbounds.json"
make_payload_json "${CASE_DIR}/p.json" "device" "hybrid" 0
make_bundle "${CASE_DIR}/p.json" "${CASE_DIR}/b.aegis" "V1"

_rc=0
run_setup --lazy --two-phase --stage1 --bundle "${CASE_DIR}/b.aegis" >"${CASE_DIR}/out" 2>"${CASE_DIR}/err" || _rc=$?
[ "$_rc" -ne 0 ] || fail "Scenario 5: dead key probe must abort"
assert_file_contains "${S_OPT}/etc/xray/configs/04_outbounds.json" "original-live-config" "Scenario 5: live 04_outbounds.json must remain untouched"
[ ! -f "${S_LOG}/xkeen.log" ] || fail "Scenario 5: xkeen must not be started when key probe fails"
pass "Scenario 5: Dead VLESS key probe aborted with 0 live config/xkeen mutations"

# ===========================================================================
# Scenario 6: Empty policy blackhole guard (unreachable default -> no ip policy, exit 20)
# ===========================================================================
setup_sandbox "s6_blackhole_guard"
printf 'unreachable default\n' > "${S_STATE}/policy_route"
make_payload_json "${CASE_DIR}/p.json" "device" "hybrid" 0
make_bundle "${CASE_DIR}/p.json" "${CASE_DIR}/b.aegis" "V1"

_rc=0
run_setup --lazy --two-phase --stage1 --bundle "${CASE_DIR}/b.aegis" >"${CASE_DIR}/out" 2>"${CASE_DIR}/err" || _rc=$?
assert_eq "$_rc" "20" "Scenario 6: blackhole guard must exit 20"
assert_file_contains "${CASE_DIR}/out" "__AEGIS_POLICY_MANUAL__" "Scenario 6: must print __AEGIS_POLICY_MANUAL__"
assert_file_contains "${S_LOG}/ndmc.log" "CMD=no ip policy Policy0" "Scenario 6: must delete empty Policy0 via no ip policy Policy0"
assert_file_not_contains "${S_LOG}/ndmc.log" "ip hotspot host" "Scenario 6: must NOT bind MAC to blackholed policy"
assert_file_not_contains "${S_LOG}/xkeen.log" "-start" "Scenario 6: must NOT start xkeen on blackholed policy"
assert_eq "$(cat "${S_STATE}/xray_running")" "0" "Scenario 6: xray must remain stopped"
pass "Scenario 6: Empty policy blackhole guard removed Policy0, kept XKeen stopped, exited 20"

# ===========================================================================
# Scenario 7: Happy path NDMS 5.2+, fresh XKeen install, curl -K, auto-policy,
#             MAC bind, -dgips (NOT -dgi), two-phase --stage1 -> --commit
# ===========================================================================
setup_sandbox "s7_happy_ndms52"
# Force fresh XKeen + Xray install via mock GitHub release tarball + SHA-256
rm -f "${S_OPT}/sbin/xkeen" "${S_OPT}/sbin/xray"
# Create stale geoipset to verify -dgips (and NEVER -dgi)
mkdir -p "${S_OPT}/etc/xkeen/ipset"
printf '77.88.0.0/16\n' > "${S_OPT}/etc/xkeen/ipset/ru_exclude_ipv4.lst"
make_payload_json "${CASE_DIR}/p.json" "device" "hybrid" 0
make_bundle "${CASE_DIR}/p.json" "${CASE_DIR}/b.aegis" "V1+GZ"

_rc=0
run_setup --lazy --two-phase --stage1 --bundle "${CASE_DIR}/b.aegis" >"${CASE_DIR}/s1.out" 2>"${CASE_DIR}/s1.err" || _rc=$?
assert_eq "$_rc" "0" "Scenario 7: --stage1 must exit 0 (stderr: $(cat "${CASE_DIR}/s1.err"))"
assert_file_contains "${CASE_DIR}/s1.out" "__AEGIS_STAGE1_OK__" "Scenario 7: must print __AEGIS_STAGE1_OK__"

# Verify X-Ndma-Tkn NEVER leaked into curl argv
assert_file_not_contains "${S_LOG}/curl_argv.log" "X-Ndma-Tkn" "Scenario 7: X-Ndma-Tkn must NEVER appear in curl argv"
assert_file_not_contains "${S_LOG}/curl_argv.log" "SUPER_SECRET_RCI_TOKEN_999" "Scenario 7: token value must NEVER appear in curl argv"
assert_file_contains "${S_LOG}/curl_argv.log" "[-K]" "Scenario 7: curl must use -K config file"

# Verify fresh XKeen install invoked -i auto with mandatory flags & unpacked .xkeen
[ -d "${S_OPT}/sbin/.xkeen" ] || fail "Scenario 7: _xkeen must be unpacked atomically to .xkeen"
assert_file_contains "${S_LOG}/xkeen.log" "FG=1 -i auto cores=xray xray=v25.3.6 geo=off geoipset=off cron=off autostart=off" \
    "Scenario 7: xkeen -i auto must pass stable xray tag and geo/geoipset/cron/autostart=off"

# Verify geoipset disabled via -dgips and NEVER -dgi
assert_file_contains "${S_LOG}/xkeen.log" "FG=1 -dgips" "Scenario 7: stale geoipset must be disabled via -dgips"
assert_file_not_contains "${S_LOG}/xkeen.log" " -dgi " "Scenario 7: -dgi must NEVER be called"
[ ! -f "${S_OPT}/etc/xkeen/ipset/ru_exclude_ipv4.lst" ] || fail "Scenario 7: geoipset file should be removed"

# Verify auto-policy + MAC bind + save
assert_file_contains "${S_LOG}/ndmc.log" "CMD=ip policy Policy0 permit global ISP" "Scenario 7: auto-policy must bind ISP"
assert_file_contains "${S_LOG}/ndmc.log" "CMD=ip hotspot host aa:bb:cc:dd:ee:01 policy Policy0" "Scenario 7: caller MAC must be bound"
assert_file_contains "${S_LOG}/ndmc.log" "CMD=system configuration save" "Scenario 7: NDMS config must be saved"

# Verify canary is armed before commit, then commit
[ -f "${S_TMP}/.aegis-canary-armed" ] || fail "Scenario 7: canary arm file must exist after --stage1"
[ -f "${S_TMP}/.aegis-canary.pid" ] || fail "Scenario 7: canary pid file must exist after --stage1"
_wpid="$(cat "${S_TMP}/.aegis-canary.pid")"

_rc=0
run_setup --commit >"${CASE_DIR}/c.out" 2>"${CASE_DIR}/c.err" || _rc=$?
assert_eq "$_rc" "0" "Scenario 7: --commit must exit 0 (stderr: $(cat "${CASE_DIR}/c.err"))"

[ ! -f "${S_TMP}/.aegis-canary-armed" ] || fail "Scenario 7: --commit must disarm canary"
[ ! -f "${S_TMP}/.aegis-canary.pid" ] || fail "Scenario 7: --commit must remove canary pid file"
sleep 1
if kill -0 "$_wpid" 2>/dev/null; then
    fail "Scenario 7: --commit must terminate watchdog PID $_wpid"
fi

# Verify xkeen.json 0600 + rci_token preserved
assert_eq "$(mode_str "${S_OPT}/etc/xkeen/xkeen.json")" "-rw-------" "Scenario 7: xkeen.json must be 0600"
assert_eq "$(jq -r '.xkeen.rci_token' "${S_OPT}/etc/xkeen/xkeen.json")" "SUPER_SECRET_RCI_TOKEN_999" \
    "Scenario 7: rci_token must be preserved in xkeen.json"

# Verify updater, cron, S05crond, initrc check, delays, and autostart
[ -x "${S_OPT}/bin/aegis-xkeen-update.sh" ] || fail "Scenario 7: updater script must be installed executable"
assert_file_contains "${S_OPT}/var/spool/cron/crontabs/root" "17 4 * * * ${S_OPT}/bin/aegis-xkeen-update.sh" "Scenario 7: cron entry missing"
assert_file_contains "${S_LOG}/s05crond.log" "S05crond start" "Scenario 7: S05crond must be started"
assert_file_contains "${S_LOG}/ndmc.log" "CMD=show running-config" "Scenario 7: pre-reboot check must inspect opkg initrc"
assert_file_contains "${S_LOG}/xkeen.log" "FG=1 -di 20" "Scenario 7: boot init_delay tuning missing"
assert_file_contains "${S_LOG}/xkeen.log" "FG=1 -d 60" "Scenario 7: boot start_delay tuning missing"
assert_file_contains "${S_LOG}/xkeen.log" "FG=1 -auto on" "Scenario 7: xkeen -auto on must run on commit"
assert_file_contains "${CASE_DIR}/c.err" "НЕ ПОДТВЕРЖДЁН ДО РЕАЛЬНОЙ ПЕРЕЗАГРУЗКИ" "Scenario 7: blunt reboot warning required"

# Validate generated rollback and diag scripts are strictly POSIX syntax clean
sh -n "${S_OPT}/bin/aegis-xkeen-rollback" || fail "Scenario 7: generated rollback failed sh -n"
bash --posix -n "${S_OPT}/bin/aegis-xkeen-rollback" || fail "Scenario 7: generated rollback failed bash --posix -n"
sh -n "${S_OPT}/bin/aegis-xkeen-diag" || fail "Scenario 7: generated diag failed sh -n"
bash --posix -n "${S_OPT}/bin/aegis-xkeen-diag" || fail "Scenario 7: generated diag failed bash --posix -n"
pass "Scenario 7: Happy path NDMS 5.2+ (curl -K, fresh XKeen, -dgips, auto-policy, MAC bind, --stage1 -> --commit)"

# ===========================================================================
# Scenario 8: Single-process --wait-stdin-verdict (COMMIT vs ABORT)
# ===========================================================================
# 8a: --bundle <path> + COMMIT on stdin
setup_sandbox "s8a_wait_commit"
make_payload_json "${CASE_DIR}/p.json" "device" "hybrid" 0
make_bundle "${CASE_DIR}/p.json" "${CASE_DIR}/b.aegis" "V1"

_rc=0
printf 'COMMIT\n' | run_setup --lazy --wait-stdin-verdict --bundle "${CASE_DIR}/b.aegis" \
    >"${CASE_DIR}/out" 2>"${CASE_DIR}/err" || _rc=$?
assert_eq "$_rc" "0" "Scenario 8a: COMMIT verdict must exit 0 (stderr: $(cat "${CASE_DIR}/err"))"
assert_file_contains "${CASE_DIR}/out" "__AEGIS_STAGE1_OK__" "Scenario 8a: must print __AEGIS_STAGE1_OK__"
assert_file_contains "${S_LOG}/xkeen.log" "FG=1 -auto on" "Scenario 8a: COMMIT must run commit phase"
[ ! -f "${S_TMP}/.aegis-canary-armed" ] || fail "Scenario 8a: canary must be disarmed after COMMIT"

# 8b: Both bundle AND ABORT verdict streamed on stdin (no --bundle flag!)
setup_sandbox "s8b_wait_abort"
printf '{"sentinel":"pre-abort-config"}\n' > "${S_OPT}/etc/xray/configs/04_outbounds.json"
chmod 600 "${S_OPT}/etc/xray/configs/04_outbounds.json"
make_payload_json "${CASE_DIR}/p.json" "device" "hybrid" 0
make_bundle "${CASE_DIR}/p.json" "${CASE_DIR}/b.aegis" "V1"

_rc=0
{ cat "${CASE_DIR}/b.aegis"; printf 'ABORT\n'; } | run_setup --lazy --wait-stdin-verdict \
    >"${CASE_DIR}/out" 2>"${CASE_DIR}/err" || _rc=$?
[ "$_rc" -ne 0 ] || fail "Scenario 8b: ABORT verdict must exit non-zero"
assert_file_contains "${CASE_DIR}/out" "__AEGIS_STAGE1_OK__" "Scenario 8b: must print __AEGIS_STAGE1_OK__ before reading verdict"
assert_file_contains "${S_OPT}/etc/xray/configs/04_outbounds.json" "pre-abort-config" "Scenario 8b: ABORT must roll back to pre-abort config"
assert_eq "$(cat "${S_STATE}/xray_running")" "0" "Scenario 8b: ABORT must stop XKeen"
pass "Scenario 8: Single-process --wait-stdin-verdict (COMMIT committed; stdin bundle + ABORT rolled back)"

# ===========================================================================
# Scenario 9: SSH-drop canary watchdog (AEGIS_CANARY_SECONDS=2 + dirty proxy.sh)
# ===========================================================================
setup_sandbox "s9_canary_watchdog"
make_payload_json "${CASE_DIR}/p.json" "device" "hybrid" 0
make_bundle "${CASE_DIR}/p.json" "${CASE_DIR}/b.aegis" "V1"

_rc=0
AEGIS_CANARY_SECONDS=2 run_setup --lazy --two-phase --stage1 --bundle "${CASE_DIR}/b.aegis" \
    >"${CASE_DIR}/out" 2>"${CASE_DIR}/err" || _rc=$?
assert_eq "$_rc" "0" "Scenario 9: --stage1 must exit 0"

# Simulate dirty netfilter lock contention: non-empty proxy.sh, schedule hook, live xray, dirty_stop=1
printf '#!/bin/sh\niptables -t mangle -A PREROUTING -j xkeen\n' > "${S_OPT}/etc/ndm/netfilter.d/proxy.sh"
: > "${S_OPT}/etc/ndm/schedule.d/00-xkeen-hotspot-sync.sh"
mkdir -p "${S_TMP}/.xkeen"
: > "${S_TMP}/.xkeen/ready"
printf '1\n' > "${S_STATE}/xray_running"
printf '1\n' > "${S_STATE}/dirty_stop"

# Wait up to 8s for 2-second detached watchdog to fire without calling --commit
_w9=0
while [ -f "${S_TMP}/.aegis-canary-armed" ] && [ "$_w9" -lt 8 ]; do
    sleep 1
    _w9=$((_w9 + 1))
done

[ ! -f "${S_TMP}/.aegis-canary-armed" ] || fail "Scenario 9: watchdog must clear .aegis-canary-armed"
[ ! -f "${S_TMP}/.xkeen/ready" ] || fail "Scenario 9: watchdog must remove /tmp/.xkeen/ready"
[ ! -f "${S_OPT}/etc/ndm/schedule.d/00-xkeen-hotspot-sync.sh" ] || fail "Scenario 9: watchdog must remove schedule hook"
[ ! -s "${S_OPT}/etc/ndm/netfilter.d/proxy.sh" ] || fail "Scenario 9: watchdog must truncate dirty proxy.sh to 0 bytes"
assert_eq "$(cat "${S_STATE}/xray_running")" "0" "Scenario 9: watchdog must kill xray"
assert_file_contains "${S_LOG}/xkeen.log" "FG=1 -stop" "Scenario 9: watchdog must stop XKeen with XKEEN_FOREGROUND=1"
assert_file_contains "${S_LOG}/killall.log" "killall -9 xray" "Scenario 9: watchdog must killall -9 xray on dirty stop"
pass "Scenario 9: Detached 2s SSH-drop canary watchdog stopped XKeen (XKEEN_FOREGROUND=1), cleared ready & dirty proxy.sh"

# ===========================================================================
# Scenario 10: Idempotent re-run (0 dup cron, 0600 rci_token preserved) +
#              aegis-xkeen-diag secret redaction + aegis-xkeen-rollback restoration
# ===========================================================================
setup_sandbox "s10_idem_diag_rollback"
# Seed pre-existing router state
cat > "${S_OPT}/etc/xkeen/xkeen.json" <<'EOF'
{
  "xkeen": {
    "rci_token": "SUPER_SECRET_RCI_TOKEN_999",
    "policy": "xkeen",
    "gh_proxy": "https://custom-proxy.example/"
  }
}
EOF
chmod 600 "${S_OPT}/etc/xkeen/xkeen.json"
printf '{"sentinel":"original-before-run1"}\n' > "${S_OPT}/etc/xray/configs/04_outbounds.json"
chmod 600 "${S_OPT}/etc/xray/configs/04_outbounds.json"
printf '{"sentinel":"original-routing"}\n' > "${S_OPT}/etc/xray/configs/05_routing.json"
printf '0 3 * * * /opt/bin/other-job.sh\n' > "${S_OPT}/var/spool/cron/crontabs/root"
chmod 600 "${S_OPT}/var/spool/cron/crontabs/root"

# Save checksums of pre-run1 state for exact rollback verification later
ORIG_OUTB_SHA="$(sha256_of "${S_OPT}/etc/xray/configs/04_outbounds.json")"
ORIG_ROUT_SHA="$(sha256_of "${S_OPT}/etc/xray/configs/05_routing.json")"
ORIG_XJ_SHA="$(sha256_of "${S_OPT}/etc/xkeen/xkeen.json")"
ORIG_CRON_SHA="$(sha256_of "${S_OPT}/var/spool/cron/crontabs/root")"

# Run 1 (multi-key with 00_observatory.json)
make_payload_json "${CASE_DIR}/p1.json" "device" "hybrid" 1
make_bundle "${CASE_DIR}/p1.json" "${CASE_DIR}/b1.aegis" "V1"
run_setup --lazy --two-phase --stage1 --bundle "${CASE_DIR}/b1.aegis" >/dev/null 2>"${CASE_DIR}/r1s1.err" \
    || fail "Scenario 10: run 1 stage1 failed: $(cat "${CASE_DIR}/r1s1.err")"
run_setup --commit >/dev/null 2>"${CASE_DIR}/r1c.err" \
    || fail "Scenario 10: run 1 commit failed: $(cat "${CASE_DIR}/r1c.err")"
SNAP1="$(readlink "${S_OPT}/backups/aegis-xkeen/latest")"
[ -f "${S_OPT}/etc/xray/configs/00_observatory.json" ] || fail "Scenario 10: run 1 should install 00_observatory.json"

# Sleep 1s so snapshot 2 gets a distinct timestamp, then Run 2 (single-key idempotent re-run)
sleep 1
make_payload_json "${CASE_DIR}/p2.json" "device" "hybrid" 0
make_bundle "${CASE_DIR}/p2.json" "${CASE_DIR}/b2.aegis" "V1"
run_setup --lazy --two-phase --stage1 --bundle "${CASE_DIR}/b2.aegis" >/dev/null 2>"${CASE_DIR}/r2s1.err" \
    || fail "Scenario 10: run 2 stage1 failed: $(cat "${CASE_DIR}/r2s1.err")"
run_setup --commit >/dev/null 2>"${CASE_DIR}/r2c.err" \
    || fail "Scenario 10: run 2 commit failed: $(cat "${CASE_DIR}/r2c.err")"

# Assert idempotency: 00_observatory.json removed, 0600 rci_token & gh_proxy preserved, 0 dup cron lines, -i auto skipped
[ ! -f "${S_OPT}/etc/xray/configs/00_observatory.json" ] || fail "Scenario 10: obsolete 00_observatory.json must be removed on single-key re-run"
assert_eq "$(mode_str "${S_OPT}/etc/xkeen/xkeen.json")" "-rw-------" "Scenario 10: xkeen.json must stay 0600"
assert_eq "$(jq -r '.xkeen.rci_token' "${S_OPT}/etc/xkeen/xkeen.json")" "SUPER_SECRET_RCI_TOKEN_999" "Scenario 10: rci_token must survive re-run"
assert_eq "$(jq -r '.xkeen.gh_proxy' "${S_OPT}/etc/xkeen/xkeen.json")" "https://custom-proxy.example/" "Scenario 10: gh_proxy must survive re-run"
_cron_cnt="$(grep -c 'aegis-xkeen-update\.sh' "${S_OPT}/var/spool/cron/crontabs/root")"
assert_eq "$_cron_cnt" "1" "Scenario 10: cron must have exactly 1 aegis-xkeen-update.sh line (0 duplicates)"
assert_file_contains "${S_OPT}/var/spool/cron/crontabs/root" "/opt/bin/other-job.sh" "Scenario 10: pre-existing cron jobs must be preserved"
assert_file_not_contains "${S_LOG}/xkeen.log" " -i auto " "Scenario 10: pre-installed xkeen/xray must skip -i auto"

# Assert aegis-xkeen-diag secret redaction (even when secrets appear in Xray error.log!)
cat > "${S_OPT}/var/log/xray/error.log" <<'EOF'
2026/12/29 [Warning] failed to dial 203.0.113.77:443 id=11111111-2222-3333-4444-555555555555 pbk=TEST_PUBKEY_SECRET_XYZ987
2026/12/29 [Warning] header X-Ndma-Tkn: SUPER_SECRET_RCI_TOKEN_999 path=/secret-xhttp-path spx=/secret-spider-path
EOF
PATH="${S_BIN}:${PATH}" MOCK_STATE="$S_STATE" MOCK_LOG="$S_LOG" \
    "${S_OPT}/bin/aegis-xkeen-diag" > "${CASE_DIR}/diag.out" 2>"${CASE_DIR}/diag.err" \
    || fail "Scenario 10: aegis-xkeen-diag failed: $(cat "${CASE_DIR}/diag.err")"

assert_file_not_contains "${CASE_DIR}/diag.out" "11111111-2222-3333-4444-555555555555" "Scenario 10: UUID leaked in diag!"
assert_file_not_contains "${CASE_DIR}/diag.out" "TEST_PUBKEY_SECRET_XYZ987" "Scenario 10: publicKey leaked in diag!"
assert_file_not_contains "${CASE_DIR}/diag.out" "SUPER_SECRET_RCI_TOKEN_999" "Scenario 10: rci_token leaked in diag!"
assert_file_not_contains "${CASE_DIR}/diag.out" "203.0.113.77" "Scenario 10: VPS IP leaked in diag!"
assert_file_not_contains "${CASE_DIR}/diag.out" "/secret-xhttp-path" "Scenario 10: XHTTP path leaked in diag!"
assert_file_not_contains "${CASE_DIR}/diag.out" "/secret-spider-path" "Scenario 10: spiderX leaked in diag!"
assert_file_contains "${CASE_DIR}/diag.out" "[REDACTED]" "Scenario 10: diag output should show [REDACTED] markers"
assert_file_contains "${CASE_DIR}/diag.out" "yandex.ru/internet" "Scenario 10: diag should include verified yandex.ru/internet SSR hint"
assert_file_contains "${CASE_DIR}/diag.out" "proxy_dns" "Scenario 10: diag should include 02_dns vs proxy_dns truth"

# Assert aegis-xkeen-rollback exact restoration to pre-run1 snapshot ($SNAP1)
PATH="${S_BIN}:${PATH}" MOCK_STATE="$S_STATE" MOCK_LOG="$S_LOG" \
    "${S_OPT}/bin/aegis-xkeen-rollback" "$SNAP1" > "${CASE_DIR}/rb.out" 2>"${CASE_DIR}/rb.err" \
    || fail "Scenario 10: aegis-xkeen-rollback failed: $(cat "${CASE_DIR}/rb.err")"

assert_eq "$(sha256_of "${S_OPT}/etc/xray/configs/04_outbounds.json")" "$ORIG_OUTB_SHA" "Scenario 10: 04_outbounds.json must match original byte-for-byte"
assert_eq "$(sha256_of "${S_OPT}/etc/xray/configs/05_routing.json")" "$ORIG_ROUT_SHA" "Scenario 10: 05_routing.json must match original byte-for-byte"
assert_eq "$(sha256_of "${S_OPT}/etc/xkeen/xkeen.json")" "$ORIG_XJ_SHA" "Scenario 10: xkeen.json must match original byte-for-byte"
assert_eq "$(mode_str "${S_OPT}/etc/xkeen/xkeen.json")" "-rw-------" "Scenario 10: restored xkeen.json must be 0600"
assert_eq "$(sha256_of "${S_OPT}/var/spool/cron/crontabs/root")" "$ORIG_CRON_SHA" "Scenario 10: crontab.root must match original byte-for-byte"
[ ! -f "${S_OPT}/etc/xray/dat/aegis-site.dat" ] || fail "Scenario 10: newly installed aegis-site.dat must be removed on rollback"
[ ! -f "${S_OPT}/bin/aegis-xkeen-update.sh" ] || fail "Scenario 10: newly installed updater must be removed on rollback"
assert_eq "$(cat "${S_STATE}/xray_running")" "0" "Scenario 10: XKeen must remain stopped (was stopped before run1)"
pass "Scenario 10: Idempotent re-run (0 dup cron, 0600 rci_token), diag redaction, and rollback restoration passed"

# ===========================================================================
# Scenario 11 (#1): Atomic backup latest symlink on ubifs (MAX_BACKUPS=1)
#                   survives 2 consecutive installs and aegis-xkeen-rollback
# ===========================================================================
setup_sandbox "s11_ubifs_latest_symlink"
cat > "${S_PROC}/mounts" <<EOF
/dev/root / squashfs ro 0 0
ubi0:opt ${S_OPT} ubifs rw,noatime 0 0
tmpfs ${S_TMP} tmpfs rw 0 0
EOF
printf '{"sentinel":"pre-run1-ubifs"}\n' > "${S_OPT}/etc/xray/configs/04_outbounds.json"
chmod 600 "${S_OPT}/etc/xray/configs/04_outbounds.json"

make_payload_json "${CASE_DIR}/p1.json" "device" "hybrid" 0
make_bundle "${CASE_DIR}/p1.json" "${CASE_DIR}/b1.aegis" "V1"
run_setup --lazy --two-phase --stage1 --bundle "${CASE_DIR}/b1.aegis" >/dev/null 2>"${CASE_DIR}/r1.err" \
    || fail "Scenario 11: run 1 stage1 failed: $(cat "${CASE_DIR}/r1.err")"
run_setup --commit >/dev/null 2>"${CASE_DIR}/r1c.err" \
    || fail "Scenario 11: run 1 commit failed: $(cat "${CASE_DIR}/r1c.err")"
SNAP1_U="$(readlink "${S_OPT}/backups/aegis-xkeen/latest")"
[ -n "$SNAP1_U" ] && [ -d "${S_OPT}/backups/aegis-xkeen/latest" ] || fail "Scenario 11: run 1 latest symlink invalid"

# Tag Run 1 installed 04_outbounds.json so we can verify rollback restores Run 1 (not wiped!)
RUN1_OUTB_SHA="$(sha256_of "${S_OPT}/etc/xray/configs/04_outbounds.json")"

sleep 1
make_payload_json "${CASE_DIR}/p2.json" "device" "hybrid" 1
make_bundle "${CASE_DIR}/p2.json" "${CASE_DIR}/b2.aegis" "V1"
run_setup --lazy --two-phase --stage1 --bundle "${CASE_DIR}/b2.aegis" >/dev/null 2>"${CASE_DIR}/r2.err" \
    || fail "Scenario 11: run 2 stage1 failed: $(cat "${CASE_DIR}/r2.err")"
run_setup --commit >/dev/null 2>"${CASE_DIR}/r2c.err" \
    || fail "Scenario 11: run 2 commit failed: $(cat "${CASE_DIR}/r2c.err")"
SNAP2_U="$(readlink "${S_OPT}/backups/aegis-xkeen/latest")"
[ "$SNAP2_U" != "$SNAP1_U" ] || fail "Scenario 11: latest symlink stuck on SNAP1 ($SNAP1_U)"
[ -d "${S_OPT}/backups/aegis-xkeen/latest" ] || fail "Scenario 11: latest symlink is dangling after ubifs MAX_BACKUPS=1 rotation!"
[ ! -e "${S_OPT}/backups/aegis-xkeen/${SNAP1_U}" ] || fail "Scenario 11: SNAP1 should be rotated out on ubifs MAX_BACKUPS=1"

PATH="${S_BIN}:${PATH}" MOCK_STATE="$S_STATE" MOCK_LOG="$S_LOG" \
    "${S_OPT}/bin/aegis-xkeen-rollback" >"${CASE_DIR}/rb.out" 2>"${CASE_DIR}/rb.err" \
    || fail "Scenario 11: aegis-xkeen-rollback failed on ubifs latest: $(cat "${CASE_DIR}/rb.err")"
assert_eq "$(sha256_of "${S_OPT}/etc/xray/configs/04_outbounds.json")" "$RUN1_OUTB_SHA" \
    "Scenario 11: rollback via latest must restore Run 1 config"
pass "Scenario 11 (#1): ubifs MAX_BACKUPS=1 consecutive installs updated latest symlink cleanly and rollback succeeded"

# ===========================================================================
# Scenario 12 (#2): Re-run while xray is already running reloads cleanly
#                   (stop_xkeen_sync before xkeen -start) & emits __AEGIS_VPN_IP__
# ===========================================================================
setup_sandbox "s12_rerun_active_xkeen"
printf '1\n' > "${S_STATE}/strict_already_running"
printf '1\n' > "${S_STATE}/xray_running"
printf 'STALE_ROUTING_SHA\n' > "${S_STATE}/loaded_routing.sha"
printf '{"Policy0":{"id":"Policy0","description":"xkeen","mark":"ffffd01","table":44}}\n' > "${S_STATE}/policies.json"
printf '{"host":[{"ip":"192.168.1.50","mac":"aa:bb:cc:dd:ee:01","policy":"Policy0"}]}\n' > "${S_STATE}/hotspot.json"

make_payload_json "${CASE_DIR}/p.json" "device" "hybrid" 0
make_bundle "${CASE_DIR}/p.json" "${CASE_DIR}/b.aegis" "V1"
run_setup --lazy --two-phase --stage1 --bundle "${CASE_DIR}/b.aegis" >"${CASE_DIR}/s1.out" 2>"${CASE_DIR}/s1.err" \
    || fail "Scenario 12: stage1 failed: $(cat "${CASE_DIR}/s1.err")"

assert_file_contains "${CASE_DIR}/s1.out" "__AEGIS_VPN_IP__=198.51.100.42" "Scenario 12: must emit __AEGIS_VPN_IP__=<ip>"
assert_file_contains "${CASE_DIR}/s1.out" "__AEGIS_STAGE1_OK__" "Scenario 12: must emit __AEGIS_STAGE1_OK__"
_vpn_ln="$(grep -n '^__AEGIS_VPN_IP__=' "${CASE_DIR}/s1.out" | head -n 1 | cut -d: -f1)"
_ok_ln="$(grep -n '^__AEGIS_STAGE1_OK__$' "${CASE_DIR}/s1.out" | head -n 1 | cut -d: -f1)"
[ "$_vpn_ln" -lt "$_ok_ln" ] || fail "Scenario 12: __AEGIS_VPN_IP__ must be emitted before __AEGIS_STAGE1_OK__"
assert_file_contains "${S_LOG}/xkeen.log" "FG=1 -stop" "Scenario 12: stop_xkeen_sync must run before xkeen -start"
_new_rout_sha="$(sha256_of "${S_OPT}/etc/xray/configs/05_routing.json")"
assert_eq "$(cat "${S_STATE}/loaded_routing.sha")" "$_new_rout_sha" \
    "Scenario 12: xkeen -start must reload new 05_routing.json (not no-op while xray was already running)"
run_setup --commit >/dev/null 2>&1 || fail "Scenario 12: commit failed"
pass "Scenario 12 (#2): Active-XKeen re-run stopped/reloaded xray cleanly and emitted __AEGIS_VPN_IP__ before __AEGIS_STAGE1_OK__"

# ===========================================================================
# Scenario 13 (#4): Flat Xray v25/v26 Trojan + SS-2022 + SOCKS5 + VLESS enc +
#                   XHTTP extra + tcp/kcp + gh_proxy redaction & RCI_TOK filter
# ===========================================================================
setup_sandbox "s13_diag_v25_secrets"
make_payload_json "${CASE_DIR}/p.json" "device" "hybrid" 0
make_bundle "${CASE_DIR}/p.json" "${CASE_DIR}/b.aegis" "V1"
run_setup --lazy --two-phase --stage1 --bundle "${CASE_DIR}/b.aegis" >/dev/null 2>"${CASE_DIR}/s1.err" \
    || fail "Scenario 13: stage1 failed: $(cat "${CASE_DIR}/s1.err")"
run_setup --commit >/dev/null 2>&1 || fail "Scenario 13: commit failed"

# Overwrite 04_outbounds.json with real flat Xray v25/v26 schema (Trojan, SS-2022, SOCKS5, VLESS enc + XHTTP extra + KCP seed)
cat > "${S_OPT}/etc/xray/configs/04_outbounds.json" <<'EOF'
{
  "outbounds": [
    {
      "tag": "proxy-1",
      "protocol": "vless",
      "settings": {
        "address": "vless-flat.secret.example",
        "port": 443,
        "id": "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee",
        "encryption": "mlkem768x25519plus.native.0rtt.FLAT_VLESS_ENC_KEY_777"
      },
      "streamSettings": {
        "network": "xhttp",
        "security": "reality",
        "realitySettings": {
          "serverName": "sni-flat.example",
          "publicKey": "FLAT_REALITY_PUBKEY_999"
        },
        "xhttpSettings": {
          "path": "/flat-xhttp-path",
          "host": "xhttp-host.secret.example",
          "extra": {
            "downloadSettings": {
              "address": "extra-cdn.secret.example",
              "xhttpSettings": {
                "host": "extra-cdn-host.secret.example",
                "path": "/secret-extra-dl-path"
              }
            },
            "headers": { "X-Secret-Hdr": "EXTRA_HEADER_TOKEN_555" }
          }
        }
      }
    },
    {
      "tag": "proxy-2",
      "protocol": "trojan",
      "settings": {
        "address": "trojan-flat.secret.example",
        "port": 443,
        "password": "FLAT_TROJAN_PASSWORD_888"
      },
      "streamSettings": {
        "network": "tcp",
        "tcpSettings": {
          "header": {
            "type": "http",
            "request": {
              "path": ["/secret-tcp-http-path"],
              "headers": { "Host": ["tcp-host.secret.example"] }
            }
          }
        }
      }
    },
    {
      "tag": "proxy-3",
      "protocol": "shadowsocks",
      "settings": {
        "address": "ss-flat.secret.example",
        "port": 8388,
        "method": "2022-blake3-aes-128-gcm",
        "password": "SS2022_BASE64_KEY_SECRET_444=="
      }
    },
    {
      "tag": "proxy-4",
      "protocol": "socks",
      "settings": {
        "address": "socks-flat.secret.example",
        "port": 1080,
        "user": "FLAT_SOCKS_USER_333",
        "pass": "FLAT_SOCKS_PASS_222"
      },
      "streamSettings": {
        "network": "kcp",
        "kcpSettings": { "seed": "FLAT_KCP_SEED_111" }
      }
    }
  ]
}
EOF
chmod 600 "${S_OPT}/etc/xray/configs/04_outbounds.json"

cat > "${S_OPT}/etc/xkeen/xkeen.json" <<'EOF'
{
  "xkeen": {
    "rci_token": "SUPER_SECRET_RCI_TOKEN_999",
    "gh_proxy": "https://private-mirror.secret.example/tok123/"
  }
}
EOF
chmod 600 "${S_OPT}/etc/xkeen/xkeen.json"

cat > "${S_OPT}/var/log/xray/error.log" <<'EOF'
err1: FLAT_TROJAN_PASSWORD_888 SS2022_BASE64_KEY_SECRET_444== FLAT_SOCKS_USER_333 FLAT_SOCKS_PASS_222
err2: mlkem768x25519plus.native.0rtt.FLAT_VLESS_ENC_KEY_777 extra-cdn.secret.example /secret-extra-dl-path EXTRA_HEADER_TOKEN_555
err3: /secret-tcp-http-path tcp-host.secret.example FLAT_KCP_SEED_111 https://private-mirror.secret.example/tok123/
err4: json {"user":"JSON_FALLBACK_USER","pass":"JSON_FALLBACK_PASS","encryption":"JSON_FALLBACK_ENC","seed":"JSON_FALLBACK_SEED","gh_proxy":"JSON_FALLBACK_GHP"}
EOF

PATH="${S_BIN}:${PATH}" MOCK_STATE="$S_STATE" MOCK_LOG="$S_LOG" \
    "${S_OPT}/bin/aegis-xkeen-diag" > "${CASE_DIR}/diag.out" 2>"${CASE_DIR}/diag.err" \
    || fail "Scenario 13: aegis-xkeen-diag failed: $(cat "${CASE_DIR}/diag.err")"

for _sec in \
    "FLAT_TROJAN_PASSWORD_888" \
    "SS2022_BASE64_KEY_SECRET_444==" \
    "FLAT_SOCKS_USER_333" \
    "FLAT_SOCKS_PASS_222" \
    "FLAT_VLESS_ENC_KEY_777" \
    "extra-cdn.secret.example" \
    "/secret-extra-dl-path" \
    "EXTRA_HEADER_TOKEN_555" \
    "/secret-tcp-http-path" \
    "tcp-host.secret.example" \
    "FLAT_KCP_SEED_111" \
    "private-mirror.secret.example" \
    "JSON_FALLBACK_USER" \
    "JSON_FALLBACK_PASS" \
    "JSON_FALLBACK_ENC" \
    "JSON_FALLBACK_SEED" \
    "JSON_FALLBACK_GHP"
do
    assert_file_not_contains "${CASE_DIR}/diag.out" "$_sec" "Scenario 13: secret leaked in diag output: $_sec"
done

# Verify malformed RCI_TOK with quote/newline is rejected and NOT injected into curl -K
jq -n '{xkeen:{rci_token:"bad\"\nurl = \"http://evil.invalid"}}' > "${S_OPT}/etc/xkeen/xkeen.json"
chmod 600 "${S_OPT}/etc/xkeen/xkeen.json"
PATH="${S_BIN}:${PATH}" MOCK_STATE="$S_STATE" MOCK_LOG="$S_LOG" \
    "${S_OPT}/bin/aegis-xkeen-diag" > "${CASE_DIR}/diag_badtok.out" 2>"${CASE_DIR}/diag_badtok.err" \
    || fail "Scenario 13b: diag with invalid rci_token failed"
assert_file_contains "${CASE_DIR}/diag_badtok.out" "rci_token: EMPTY" "Scenario 13b: invalid rci_token must be cleared before writing curl -K"
pass "Scenario 13 (#4): Flat Xray v25/v26 secrets (Trojan, SS-2022, SOCKS5, VLESS enc, XHTTP extra, tcp/kcp, gh_proxy) redacted & invalid RCI_TOK neutralized"

# ===========================================================================
# Scenario 14 (#6): 2s cold-start xray probe + 2-key failover (proxy-1 dead, proxy-2 alive)
# ===========================================================================
# 14a: 2s cold-start xray
setup_sandbox "s14a_coldstart_probe"
printf '2\n' > "${S_STATE}/xray_coldstart_delay"
printf '1\n' > "${S_STATE}/require_ss_listen"
make_payload_json "${CASE_DIR}/p.json" "device" "hybrid" 0
make_bundle "${CASE_DIR}/p.json" "${CASE_DIR}/b.aegis" "V1"
run_setup --lazy --two-phase --stage1 --bundle "${CASE_DIR}/b.aegis" >"${CASE_DIR}/s1.out" 2>"${CASE_DIR}/s1.err" \
    || fail "Scenario 14a: 2s cold-start xray probe should succeed (stderr: $(cat "${CASE_DIR}/s1.err"))"
assert_file_contains "${CASE_DIR}/s1.out" "__AEGIS_STAGE1_OK__" "Scenario 14a: must pass after 2s cold-start"
run_setup --commit >/dev/null 2>&1 || true

# 14b: 2-key failover where proxy-1 (port 10855) fails and proxy-2 (port 10856) succeeds
setup_sandbox "s14b_multikey_failover"
make_payload_json "${CASE_DIR}/p.json" "device" "hybrid" 1
_multi_outb='{"outbounds":[{"tag":"proxy-1","protocol":"vless","settings":{"address":"203.0.113.11","port":443,"id":"11111111-2222-3333-4444-555555555551"}},{"tag":"proxy-2","protocol":"vless","settings":{"address":"203.0.113.22","port":443,"id":"11111111-2222-3333-4444-555555555552"}},{"tag":"direct","protocol":"freedom"},{"tag":"block","protocol":"blackhole"}]}'
jq --arg f04 "$_multi_outb" '.files["04_outbounds.json"] = $f04' "${CASE_DIR}/p.json" > "${CASE_DIR}/p2.json"
make_bundle "${CASE_DIR}/p2.json" "${CASE_DIR}/b.aegis" "V1"
printf '10855\n' > "${S_STATE}/probe_fail_ports"
printf '198.51.100.88\n' > "${S_STATE}/probe_ip_10856"

run_setup --lazy --two-phase --stage1 --bundle "${CASE_DIR}/b.aegis" >"${CASE_DIR}/s1.out" 2>"${CASE_DIR}/s1.err" \
    || fail "Scenario 14b: 2-key failover must succeed when proxy-2 is healthy (stderr: $(cat "${CASE_DIR}/s1.err"))"
assert_file_contains "${CASE_DIR}/s1.err" "[WARN] VPN-узел proxy-1 не отвечает" "Scenario 14b: must log [WARN] for dead proxy-1"
assert_file_contains "${CASE_DIR}/s1.out" "__AEGIS_VPN_IP__=198.51.100.88" "Scenario 14b: must emit healthy proxy-2 egress IP"
assert_file_contains "${CASE_DIR}/s1.out" "__AEGIS_STAGE1_OK__" "Scenario 14b: must emit __AEGIS_STAGE1_OK__"
run_setup --commit >/dev/null 2>&1 || true

# 14c: Both proxy-1 and proxy-2 dead -> must fail with 0 live changes
setup_sandbox "s14c_multikey_all_dead"
printf '{"sentinel":"keep-live-untouched"}\n' > "${S_OPT}/etc/xray/configs/04_outbounds.json"
chmod 600 "${S_OPT}/etc/xray/configs/04_outbounds.json"
make_payload_json "${CASE_DIR}/p.json" "device" "hybrid" 1
jq --arg f04 "$_multi_outb" '.files["04_outbounds.json"] = $f04' "${CASE_DIR}/p.json" > "${CASE_DIR}/p2.json"
make_bundle "${CASE_DIR}/p2.json" "${CASE_DIR}/b.aegis" "V1"
printf '10855\n10856\n' > "${S_STATE}/probe_fail_ports"
_rc=0
run_setup --lazy --two-phase --stage1 --bundle "${CASE_DIR}/b.aegis" >"${CASE_DIR}/s1.out" 2>"${CASE_DIR}/s1.err" || _rc=$?
[ "$_rc" -ne 0 ] || fail "Scenario 14c: must fail when ALL proxy outbounds fail"
assert_file_contains "${S_OPT}/etc/xray/configs/04_outbounds.json" "keep-live-untouched" "Scenario 14c: live config must stay untouched"
pass "Scenario 14 (#6): 2s cold-start probe succeeded, 2-key failover passed with [WARN] on dead proxy-1, all-dead aborted cleanly"

# ===========================================================================
# Scenario 15 (#7): IPv6 caller ip neigh MAC lookup + unconfirmed MAC exit 20
# ===========================================================================
# 15a: IPv6 caller with zone suffix resolved via ip neigh (case-insensitive MAC match)
setup_sandbox "s15a_ipv6_neigh_mac"
printf 'fd00::50 dev br0 lladdr AA:BB:CC:DD:EE:01 REACHABLE\n' > "${S_STATE}/neigh"
make_payload_json "${CASE_DIR}/p.json" "device" "hybrid" 0
make_bundle "${CASE_DIR}/p.json" "${CASE_DIR}/b.aegis" "V1"
_rc=0
TEST_SSH_CLIENT="fd00::50%br0 54321 222" run_setup --lazy --two-phase --stage1 --bundle "${CASE_DIR}/b.aegis" \
    >"${CASE_DIR}/s1.out" 2>"${CASE_DIR}/s1.err" || _rc=$?
assert_eq "$_rc" "0" "Scenario 15a: IPv6 caller resolved via ip neigh must exit 0 (stderr: $(cat "${CASE_DIR}/s1.err"))"
assert_file_contains "${S_LOG}/ndmc.log" "CMD=ip hotspot host aa:bb:cc:dd:ee:01 policy Policy0" "Scenario 15a: MAC resolved from ip neigh must be bound"
assert_file_contains "${CASE_DIR}/s1.out" "__AEGIS_STAGE1_OK__" "Scenario 15a: must emit __AEGIS_STAGE1_OK__"
run_setup --commit >/dev/null 2>&1 || true

# 15b: Unconfirmed MAC under TWO_PHASE=1 -> exit 20 (__AEGIS_POLICY_MANUAL__), no xkeen -start, configs intact
setup_sandbox "s15b_unconfirmed_mac_exit20"
make_payload_json "${CASE_DIR}/p.json" "device" "hybrid" 0
make_bundle "${CASE_DIR}/p.json" "${CASE_DIR}/b.aegis" "V1"
_rc=0
TEST_SSH_CLIENT="fd00::99 54321 222" run_setup --lazy --two-phase --stage1 --bundle "${CASE_DIR}/b.aegis" \
    >"${CASE_DIR}/s1.out" 2>"${CASE_DIR}/s1.err" || _rc=$?
assert_eq "$_rc" "20" "Scenario 15b: unconfirmed caller MAC under TWO_PHASE=1 must exit 20"
assert_file_contains "${CASE_DIR}/s1.out" "__AEGIS_POLICY_MANUAL__" "Scenario 15b: must emit __AEGIS_POLICY_MANUAL__"
assert_file_not_contains "${S_LOG}/xkeen.log" "-start" "Scenario 15b: must NOT start xkeen when caller MAC is unbound"
assert_eq "$(cat "${S_STATE}/xray_running")" "0" "Scenario 15b: xray must remain stopped"
[ -f "${S_OPT}/etc/xray/configs/05_routing.json" ] || fail "Scenario 15b: validated configs must remain intact"
pass "Scenario 15 (#7): IPv6 caller ip neigh MAC lookup bound Policy0; unconfirmed MAC returned exit 20 without starting XKeen"

# ===========================================================================
# Scenario 16 (#11): Clean-install manifest was_installed:false, preserve larger
#                    start_delay=90, and gate delays/reboot banner on autostart
# ===========================================================================
# 16a: Clean install -> manifest.json records was_installed: false & had_xkeen_json: false
setup_sandbox "s16a_clean_manifest"
rm -f "${S_OPT}/sbin/xkeen" "${S_OPT}/sbin/xray" "${S_OPT}/etc/xkeen/xkeen.json"
make_payload_json "${CASE_DIR}/p.json" "device" "hybrid" 0
make_bundle "${CASE_DIR}/p.json" "${CASE_DIR}/b.aegis" "V1"
run_setup --lazy --two-phase --stage1 --bundle "${CASE_DIR}/b.aegis" >/dev/null 2>"${CASE_DIR}/s1.err" \
    || fail "Scenario 16a: stage1 failed: $(cat "${CASE_DIR}/s1.err")"
assert_eq "$(jq -r '.was_installed' "${S_OPT}/backups/aegis-xkeen/latest/manifest.json")" "false" \
    "Scenario 16a: clean install manifest must have was_installed: false"
assert_eq "$(jq -r '.had_xkeen_json' "${S_OPT}/backups/aegis-xkeen/latest/manifest.json")" "false" \
    "Scenario 16a: clean install manifest must have had_xkeen_json: false"
run_setup --commit >/dev/null 2>&1 || true

# 16b: Pre-existing init_delay=30 & start_delay=90 preserved on --commit
setup_sandbox "s16b_preserve_delays"
sed 's/^init_delay=.*/init_delay="30"/; s/^start_delay=.*/start_delay="90"/' "${S_OPT}/etc/init.d/S05xkeen" > "${S_OPT}/etc/init.d/S05xkeen.tmp"
mv -f "${S_OPT}/etc/init.d/S05xkeen.tmp" "${S_OPT}/etc/init.d/S05xkeen"
chmod 755 "${S_OPT}/etc/init.d/S05xkeen"
make_payload_json "${CASE_DIR}/p.json" "device" "hybrid" 0
make_bundle "${CASE_DIR}/p.json" "${CASE_DIR}/b.aegis" "V1"
run_setup --lazy --two-phase --stage1 --bundle "${CASE_DIR}/b.aegis" >/dev/null 2>"${CASE_DIR}/s1.err" \
    || fail "Scenario 16b: stage1 failed"
run_setup --commit >/dev/null 2>"${CASE_DIR}/c.err" \
    || fail "Scenario 16b: commit failed"
assert_file_not_contains "${S_LOG}/xkeen.log" " -di 20" "Scenario 16b: must NOT clobber init_delay=30"
assert_file_not_contains "${S_LOG}/xkeen.log" " -d 60" "Scenario 16b: must NOT clobber start_delay=90"
assert_file_contains "${S_OPT}/etc/init.d/S05xkeen" 'start_delay="90"' "Scenario 16b: S05xkeen must retain start_delay=90"

# 16c: autoStart=false skips -di/-d/-auto on and omits reboot banner
setup_sandbox "s16c_no_autostart"
make_payload_json "${CASE_DIR}/p.json" "device" "hybrid" 0
jq '.autoStart = false' "${CASE_DIR}/p.json" > "${CASE_DIR}/p2.json"
make_bundle "${CASE_DIR}/p2.json" "${CASE_DIR}/b.aegis" "V1"
run_setup --lazy --two-phase --stage1 --bundle "${CASE_DIR}/b.aegis" >/dev/null 2>"${CASE_DIR}/s1.err" \
    || fail "Scenario 16c: stage1 failed"
run_setup --commit >/dev/null 2>"${CASE_DIR}/c.err" \
    || fail "Scenario 16c: commit failed"
assert_file_not_contains "${S_LOG}/xkeen.log" " -di " "Scenario 16c: must NOT run -di when autoStart=false"
assert_file_not_contains "${S_LOG}/xkeen.log" " -d " "Scenario 16c: must NOT run -d when autoStart=false"
assert_file_not_contains "${S_LOG}/xkeen.log" " -auto on" "Scenario 16c: must NOT run -auto on when autoStart=false"
assert_file_not_contains "${CASE_DIR}/c.err" "НЕ ПОДТВЕРЖДЁН ДО РЕАЛЬНОЙ ПЕРЕЗАГРУЗКИ" "Scenario 16c: must omit reboot banner when autoStart=false"
pass "Scenario 16 (#11): clean manifest was_installed=false, preserved start_delay=90, gated delays & reboot banner on autostart"

# ===========================================================================
# Scenario 17 (#13): Zero orphan sleep after --commit & read_line_with_timeout FD close
# ===========================================================================
setup_sandbox "s17_clean_canary_reap"
make_payload_json "${CASE_DIR}/p.json" "device" "hybrid" 0
make_bundle "${CASE_DIR}/p.json" "${CASE_DIR}/b.aegis" "V1"
AEGIS_CANARY_SECONDS=180 run_setup --lazy --two-phase --stage1 --bundle "${CASE_DIR}/b.aegis" >/dev/null 2>"${CASE_DIR}/s1.err" \
    || fail "Scenario 17: stage1 failed"
sleep 1
_wpid17="$(cat "${S_TMP}/.aegis-canary.pid" 2>/dev/null || true)"
_spid17="$(cat "${S_TMP}/.aegis-canary.pid.sleep" 2>/dev/null || true)"
[ -n "$_wpid17" ] && [ -n "$_spid17" ] || fail "Scenario 17: expected canary & sleep PID files"
run_setup --commit >/dev/null 2>"${CASE_DIR}/c.err" || fail "Scenario 17: commit failed"
[ ! -f "${S_TMP}/.aegis-canary.pid" ] || fail "Scenario 17: canary pid file must be removed"
[ ! -f "${S_TMP}/.aegis-canary.pid.sleep" ] || fail "Scenario 17: canary sleep pid file must be removed"
if kill -0 "$_wpid17" 2>/dev/null; then
    fail "Scenario 17: canary watchdog PID $_wpid17 survived --commit"
fi
if kill -0 "$_spid17" 2>/dev/null; then
    fail "Scenario 17: orphan sleep 180 PID $_spid17 survived --commit"
fi

# Also verify --wait-stdin-verdict timeout closes stdout EOF cleanly without hanging
_rc=0
_t0="$(date +%s)"
( sleep 4 ) | AEGIS_STDIN_TIMEOUT=1 run_setup --lazy --wait-stdin-verdict --bundle "${CASE_DIR}/b.aegis" \
    >"${CASE_DIR}/t.out" 2>"${CASE_DIR}/t.err" || _rc=$?
_t1="$(date +%s)"
[ "$_rc" -ne 0 ] || fail "Scenario 17b: timeout verdict must exit non-zero"
assert_file_contains "${CASE_DIR}/t.out" "__AEGIS_STAGE1_OK__" "Scenario 17b: must emit __AEGIS_STAGE1_OK__"
pass "Scenario 17 (#13): Zero orphan sleep 180 after --commit and clean --wait-stdin-verdict timeout"

# ===========================================================================
# Scenario 18 (Real NDMS 5.02.C.2.0-1 Titan SE): table4 (no .table),
#              Bridge5 state=up/connected=no, unregistered host auto-register,
#              and ip rule fallback when table4/table omitted
# ===========================================================================
# 18a: Existing Policy0 with real NDMS 5.2 schema (table4: 4096, NO .table) + unregistered host
setup_sandbox "s18a_real_ndms52_table4"
printf '{"Policy0":{"description":"Xkeen","mark":"ffffaaa","table4":4096,"route4":{"route":[{"destination":"0.0.0.0/0","gateway":"192.168.100.1","interface":"GigabitEthernet1","rejecting":false}]}}}\n' > "${S_STATE}/policies.json"
printf '{"GigabitEthernet1":{"id":"GigabitEthernet1","interface-name":"ISP","system-name":null,"global":true,"defaultgw":true,"connected":"yes","link":"up","state":"up","address":"192.168.100.159"},"Bridge5":{"id":"Bridge5","interface-name":"Bridge5","global":true,"defaultgw":false,"connected":"no","link":"down","state":"up"}}\n' > "${S_STATE}/interfaces.json"
printf '{"host":[{"ip":"192.168.10.85","mac":"02:25:0c:d8:4d:0c","name":"Mac","hostname":"Mac","registered":false,"policy":""}]}\n' > "${S_STATE}/hotspot.json"
make_payload_json "${CASE_DIR}/p.json" "device" "hybrid" 0
make_bundle "${CASE_DIR}/p.json" "${CASE_DIR}/b.aegis" "V1"
_rc=0
TEST_SSH_CLIENT="192.168.10.85 61455 222" run_setup --lazy --two-phase --stage1 --bundle "${CASE_DIR}/b.aegis" \
    >"${CASE_DIR}/s1.out" 2>"${CASE_DIR}/s1.err" || _rc=$?
assert_eq "$_rc" "0" "Scenario 18a: NDMS 5.2 table4 policy must pass (stderr: $(cat "${CASE_DIR}/s1.err"))"
assert_file_contains "${CASE_DIR}/s1.out" "__AEGIS_STAGE1_OK__" "Scenario 18a: must emit __AEGIS_STAGE1_OK__"
assert_file_contains "${S_LOG}/ndmc.log" "CMD=known host Mac 02:25:0c:d8:4d:0c" "Scenario 18a: must auto-register unregistered host"
assert_file_contains "${S_LOG}/ndmc.log" "CMD=ip hotspot host 02:25:0c:d8:4d:0c policy Policy0" "Scenario 18a: must bind Mac to Policy0"
run_setup --commit >/dev/null 2>&1 || true

# 18b: From-scratch policy creation with real Titan SE interfaces (GigabitEthernet1 + disconnected Bridge5 state=up)
setup_sandbox "s18b_real_ndms52_create"
printf '{}\n' > "${S_STATE}/policies.json"
printf '{"GigabitEthernet1":{"id":"GigabitEthernet1","interface-name":"ISP","system-name":null,"global":true,"defaultgw":true,"connected":"yes","link":"up","state":"up","address":"192.168.100.159"},"WifiMaster0/WifiStation0":{"id":"WifiMaster0/WifiStation0","global":true,"defaultgw":false,"connected":"no","link":"down","state":"down"},"Bridge5":{"id":"Bridge5","interface-name":"Bridge5","global":true,"defaultgw":false,"connected":"no","link":"down","state":"up"}}\n' > "${S_STATE}/interfaces.json"
printf '{"host":[{"ip":"192.168.10.85","mac":"02:25:0c:d8:4d:0c","name":"Mac","hostname":"Mac","registered":true,"policy":""}]}\n' > "${S_STATE}/hotspot.json"
make_payload_json "${CASE_DIR}/p.json" "device" "hybrid" 0
make_bundle "${CASE_DIR}/p.json" "${CASE_DIR}/b.aegis" "V1"
_rc=0
TEST_SSH_CLIENT="192.168.10.85 61455 222" run_setup --lazy --two-phase --stage1 --bundle "${CASE_DIR}/b.aegis" \
    >"${CASE_DIR}/s1.out" 2>"${CASE_DIR}/s1.err" || _rc=$?
assert_eq "$_rc" "0" "Scenario 18b: from-scratch Titan SE policy creation must exit 0 (stderr: $(cat "${CASE_DIR}/s1.err"))"
assert_file_contains "${S_LOG}/ndmc.log" "CMD=ip policy Policy0 permit global GigabitEthernet1" "Scenario 18b: must permit GigabitEthernet1 ignoring Bridge5"
assert_file_contains "${S_LOG}/ndmc.log" "CMD=ip hotspot host 02:25:0c:d8:4d:0c policy Policy0" "Scenario 18b: must bind caller MAC"
run_setup --commit >/dev/null 2>&1 || true
# 18c: Dual-stack VPS returning IPv6 on cloudflare trace + IPv4 on ipv4.icanhazip.com -> emits BOTH in __AEGIS_VPN_IP__
setup_sandbox "s18c_dualstack_vpn_ip"
printf '2001:db8::42\n' > "${S_STATE}/probe_ip_all"
make_payload_json "${CASE_DIR}/p.json" "device" "hybrid" 1
make_bundle "${CASE_DIR}/p.json" "${CASE_DIR}/b.aegis" "V1"
_rc=0
run_setup --lazy --two-phase --stage1 --bundle "${CASE_DIR}/b.aegis" \
    >"${CASE_DIR}/s1.out" 2>"${CASE_DIR}/s1.err" || _rc=$?
assert_eq "$_rc" "0" "Scenario 18c: dual-stack probe must exit 0 (stderr: $(cat "${CASE_DIR}/s1.err"))"
assert_file_contains "${CASE_DIR}/s1.out" "__AEGIS_VPN_IP__=2001:db8::42,198.51.100.42" "Scenario 18c: must emit both IPv6 trace IP and IPv4 fallback IP"
run_setup --commit >/dev/null 2>&1 || true
pass "Scenario 18 (Real NDMS 5.2 Titan SE): table4 resolution, Bridge5 filtering, host auto-registration, from-scratch Policy0 creation & dual-stack __AEGIS_VPN_IP__ passed"

# ===========================================================================
# Local Mock NDMS 5.2 HTTP/RCI + Mock FTP Server Helpers (Scenarios 19-23)
# Strictly 127.0.0.1 ephemeral ports; zero real LAN access; all temp cleaned.
# ===========================================================================
REAL_CURL_BIN="$(command -v curl)"

write_mock_ndms_py() {
    cat > "${SANDBOX_ROOT}/mock_ndms.py" <<'PYEOF'
import hashlib
import http.server
import json
import os
import secrets
import shutil
import socket
import socketserver
import sys
import threading
import time
from pathlib import Path

cfg_path = Path(sys.argv[1])
work_dir = Path(sys.argv[2])
cfg = json.loads(cfg_path.read_text(encoding="utf-8"))

vfs_root = work_dir / "vfs"
vfs_root.mkdir(parents=True, exist_ok=True)
ssh_state_path = Path(cfg["ssh_state_file"])
stats_path = work_dir / "stats.json"
rci_log_path = work_dir / "rci_commands.log"
ftp_log_path = work_dir / "ftp_events.log"
ports_env_path = work_dir / "ports.env"

lock = threading.Lock()
state = {
    "realm": cfg.get("realm", "Keenetic"),
    "valid_user": cfg.get("valid_user", "admin"),
    "valid_pass": cfg.get("valid_pass", "TestWebPass!2026"),
    "arch": cfg.get("arch", "aarch64"),
    "model": cfg.get("model", "Netcraze Titan SE"),
    "release": cfg.get("release", "5.02.C.2.0-1"),
    "components": list(cfg.get("components", ["base", "opkg", "opkg-kmod-netfilter", "usb"])),
    "pending_components": [],
    "reboot_remaining": 0,
    "volumes": cfg.get("volumes", {}),
    "opkg_cfg": dict(cfg.get("opkg_cfg", {})),
    "tar_file": cfg.get("tar_file", ""),
    "sessions": {},
    "logs": [],
    "last_log_sent_ts": None,
    "install_pending": None,
    "stats": {
        "auth_get_count": 0,
        "auth_post_count": 0,
        "auth_ok_count": 0,
        "auth_fail_count": 0,
        "cookie_missing_on_post": 0,
        "reboot_503_count": 0,
        "ftp_login_ok": 0,
        "ftp_stor_files": [],
        "online_install_urls": [],
        "rci_commands": [],
        "max_show_log_parse_ms": 0,
        "last_show_log_bytes": 0,
        "saved": False,
    },
}

# Optional large realistic ring-buffer noise logs for performance testing (~200+ KB)
for _ni in range(1, int(cfg.get("seed_noise_logs", 0)) + 1):
    state["logs"].append({
        "id": _ni,
        "timestamp": "Dec 30 00:12:34",
        "ident": "ndm",
        "message": f"Core::Syslog: routine router link event #{_ni} on GigabitEthernet0/Vlan2 status up 1000Mbps full-duplex",
    })

# Build volume alias map -> canonical VFS directory name
alias_map = {}
for vkey, vmeta in state["volumes"].items():
    base = vkey.rstrip(":")
    canon = vmeta.get("label") or base
    (vfs_root / canon).mkdir(parents=True, exist_ok=True)
    for cand in (vkey, base, vmeta.get("label", ""), vmeta.get("uuid", "")):
        if cand:
            alias_map[cand.rstrip(":")] = canon
            alias_map[cand.rstrip(":") + ":"] = canon

# Seed initial VFS files specified in config
for rel_path, content in cfg.get("initial_vfs_files", {}).items():
    full = vfs_root / rel_path
    full.parent.mkdir(parents=True, exist_ok=True)
    full.write_text(content, encoding="utf-8")


def save_stats_locked():
    tmp = work_dir / "stats.json.tmp"
    tmp.write_text(json.dumps(state["stats"], indent=2), encoding="utf-8")
    tmp.replace(stats_path)


def add_log_locked(ident, msg):
    state["logs"].append({"ident": ident, "message": msg})


def resolve_ndm_path(raw_path):
    p = raw_path.strip()
    if ":" not in p:
        return None, None
    vol, rest = p.split(":", 1)
    canon = alias_map.get(vol) or alias_map.get(vol + ":")
    if not canon:
        return None, None
    rest_clean = rest.lstrip("/")
    target = (vfs_root / canon / rest_clean).resolve()
    root_res = (vfs_root / canon).resolve()
    if root_res != target and root_res not in target.parents:
        return None, None
    return canon, target


def resolve_ftp_path(ftp_path):
    parts = [seg for seg in ftp_path.replace("\\", "/").split("/") if seg and seg not in (".", "..")]
    if not parts:
        return vfs_root
    canon = alias_map.get(parts[0], parts[0])
    target = (vfs_root / canon).joinpath(*parts[1:]).resolve()
    root_res = vfs_root.resolve()
    if root_res != target and root_res not in target.parents:
        return None
    return target


def extract_cookie(cookie_hdr, name):
    if not cookie_hdr:
        return ""
    for item in cookie_hdr.split(";"):
        k, sep, v = item.strip().partition("=")
        if sep and k.strip() == name:
            return v.strip()
    return ""


def advance_install_locked():
    pend = state["install_pending"]
    if not pend:
        return
    if pend["polls_left"] > 0:
        pend["polls_left"] -= 1
        return
    vdir = Path(pend["vdir"])
    initd = vdir / "etc" / "init.d"
    initd.mkdir(parents=True, exist_ok=True)
    doinst = initd / "doinstall"
    if doinst.exists():
        doinst.unlink()
    (initd / "rc.unslung").write_text("#!/bin/sh\nexit 0\n", encoding="utf-8")
    (initd / "S51dropbear").write_text("#!/bin/sh\nexit 0\n", encoding="utf-8")
    add_log_locked("installer", "Info: Entware installation finished!")
    ssh_state_path.write_text("1\n", encoding="utf-8")
    state["install_pending"] = None


def execute_parse_locked(cmd):
    state["stats"]["rci_commands"].append(cmd)
    with rci_log_path.open("a", encoding="utf-8") as fh:
        fh.write(cmd + "\n")

    if cmd.startswith("ls "):
        target_arg = cmd[3:].strip()
        if state["last_log_sent_ts"] is not None:
            dt_ms = int((time.monotonic() - state["last_log_sent_ts"]) * 1000)
            if dt_ms > state["stats"].get("max_show_log_parse_ms", 0):
                state["stats"]["max_show_log_parse_ms"] = dt_ms
            state["last_log_sent_ts"] = None
        if state["install_pending"] and target_arg.endswith("/etc/init.d"):
            advance_install_locked()
        canon, target = resolve_ndm_path(target_arg)
        if not target or not target.is_dir():
            return {"status": [{"status": "error", "message": "not found"}]}
        entries = {}
        for child in sorted(target.iterdir(), key=lambda x: x.name):
            entries[child.name] = {"type": "D" if child.is_dir() else "F"}
        return {"ls": {"rel": target_arg, "entry": entries}}

    if cmd.startswith("mkdir "):
        target_arg = cmd[6:].strip()
        canon, target = resolve_ndm_path(target_arg)
        if not target:
            return {"status": [{"status": "error", "message": "invalid path"}]}
        target.mkdir(parents=True, exist_ok=True)
        return {"status": [{"status": "message", "message": "ok"}]}

    if cmd == "no opkg disk":
        state["opkg_cfg"].pop("disk", None)
        return {"status": [{"status": "message", "message": "ok"}]}

    if cmd.startswith("opkg disk "):
        if cfg.get("fail_opkg_disk"):
            return {"status": [{"status": "error", "message": "disk rejected"}]}
        args = cmd[len("opkg disk "):].strip().split()
        vol_arg = args[0] if args else ""
        url_arg = args[1] if len(args) > 1 else ""
        canon, vdir = resolve_ndm_path(vol_arg)
        if not vdir:
            return {"status": [{"status": "error", "message": "unknown disk"}]}
        state["opkg_cfg"]["disk"] = {"name": vol_arg}

        initd = vdir / "etc" / "init.d"
        if url_arg:
            # Branch B2-Online: native NDMS online URL install
            state["stats"]["online_install_urls"].append(url_arg)
            initd.mkdir(parents=True, exist_ok=True)
            (initd / "doinstall").write_text("#!/bin/sh\n", encoding="utf-8")
            add_log_locked("Opkg::Manager", f"downloading {url_arg}")
            add_log_locked("installer", "Info: Installing Entware from online URL...")
            state["install_pending"] = {"vdir": str(vdir), "polls_left": 1}
        elif (initd / "rc.unslung").exists() and (initd / "S51dropbear").exists() and not (initd / "doinstall").exists():
            # Branch B1: existing intact Entware - mount without overwriting any files
            add_log_locked("Opkg::Manager", f"/opt mounted from {vol_arg}")
            ssh_state_path.write_text("1\n", encoding="utf-8")
        else:
            # Branch B2-FTP: unpack tarball already uploaded to <vol>/install/
            inst_dir = vdir / "install"
            tars = list(inst_dir.glob("*.tar.gz")) if inst_dir.is_dir() else []
            if tars:
                initd.mkdir(parents=True, exist_ok=True)
                (initd / "doinstall").write_text("#!/bin/sh\n", encoding="utf-8")
                add_log_locked("Opkg::Manager", f"unpacking {tars[0].name}...")
                add_log_locked("installer", "Info: Installing Entware from /install...")
                state["install_pending"] = {"vdir": str(vdir), "polls_left": 1}
            else:
                add_log_locked("Opkg::Manager", "no installer archive found")
        return {"status": [{"status": "message", "message": "ok"}]}

    if cmd.startswith("opkg initrc "):
        state["opkg_cfg"]["initrc"] = {"path": cmd[len("opkg initrc "):].strip()}
        return {"status": [{"status": "message", "message": "ok"}]}

    if cmd == "system configuration save":
        state["stats"]["saved"] = True
        return {"status": [{"status": "message", "message": "saved"}]}

    if cmd.startswith("components install "):
        comp = cmd[len("components install "):].strip()
        if comp in cfg.get("fail_components_install", []):
            return {"status": [{"status": "error", "message": f"unknown component {comp}"}]}
        if comp and comp not in state["pending_components"]:
            state["pending_components"].append(comp)
        return {"status": [{"status": "message", "message": f"queued {comp}"}]}

    if cmd == "show log":
        state["stats"]["parse_show_log_count"] = state["stats"].get("parse_show_log_count", 0) + 1
        if cfg.get("parse_show_log_unsupported"):
            return {"status": [{"status": "error", "message": "not supported"}]}
        log_map = {str(i + 1): entry for i, entry in enumerate(state["logs"])}
        return {"show": {"log": log_map}}

    if cmd == "components commit":
        for comp in state["pending_components"]:
            if comp not in state["components"]:
                state["components"].append(comp)
        state["pending_components"].clear()
        state["sessions"].clear()
        state["reboot_remaining"] = int(cfg.get("reboot_polls", 2))
        add_log_locked("Core::System", "Rebooting after components commit")
        return {"status": [{"status": "message", "message": "committing"}]}

    return {"status": [{"status": "message", "message": "ok"}]}


class NdmHttpHandler(http.server.BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt, *args):
        pass

    def send_json(self, code, payload, extra_headers=None, pretty=False):
        body = json.dumps(payload, indent=2 if pretty else None).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        if extra_headers:
            for k, v in extra_headers:
                self.send_header(k, v)
        self.end_headers()
        self.wfile.write(body)
        return len(body)

    def send_empty(self, code, extra_headers=None):
        self.send_response(code)
        self.send_header("Content-Length", "0")
        if extra_headers:
            for k, v in extra_headers:
                self.send_header(k, v)
        self.end_headers()

    def is_authed_locked(self):
        sid = extract_cookie(self.headers.get("Cookie", ""), "NDMSESS")
        return bool(sid and sid in state["sessions"] and state["sessions"][sid]["authed"])

    def do_GET(self):
        path = self.path.split("?", 1)[0]

        if path.startswith("/entware/") and state["tar_file"]:
            tp = Path(state["tar_file"])
            if tp.is_file():
                data = tp.read_bytes()
                self.send_response(200)
                self.send_header("Content-Type", "application/gzip")
                self.send_header("Content-Length", str(len(data)))
                self.end_headers()
                self.wfile.write(data)
                return
            self.send_empty(404)
            return

        with lock:
            if path == "/auth":
                state["stats"]["auth_get_count"] += 1
                if state["reboot_remaining"] > 0:
                    state["reboot_remaining"] -= 1
                    state["stats"]["reboot_503_count"] += 1
                    save_stats_locked()
                    self.send_empty(503)
                    return
                if self.is_authed_locked():
                    save_stats_locked()
                    self.send_empty(200)
                    return
                sid = secrets.token_hex(12)
                chal = secrets.token_hex(16)
                state["sessions"][sid] = {"challenge": chal, "authed": False}
                save_stats_locked()
                self.send_empty(
                    401,
                    [
                        ("Set-Cookie", f"NDMSESS={sid}; Path=/"),
                        ("X-NDM-Realm", state["realm"]),
                        ("X-NDM-Challenge", chal),
                    ],
                )
                return

            if not self.is_authed_locked():
                self.send_empty(401)
                return

            if path == "/rci/show/version":
                self.send_json(
                    200,
                    {
                        "model": state["model"],
                        "release": state["release"],
                        "arch": state["arch"],
                        "ndw": {"components": ",".join(state["components"])},
                    },
                )
                return

            if path == "/rci/ls":
                self.send_json(200, {"rel": "", "entry": state["volumes"]})
                return

            if path == "/rci/opkg":
                self.send_json(200, state["opkg_cfg"])
                return

            if path == "/rci/show/log":
                state["stats"]["get_show_log_count"] = state["stats"].get("get_show_log_count", 0) + 1
                if cfg.get("rci_show_log_404"):
                    save_stats_locked()
                    self.send_empty(404)
                    return
                log_map = {str(i + 1): entry for i, entry in enumerate(state["logs"])}
                blen = self.send_json(200, {"log": log_map}, pretty=bool(cfg.get("pretty_show_log")))
                state["stats"]["last_show_log_bytes"] = blen
                state["last_log_sent_ts"] = time.monotonic()
                save_stats_locked()
                return

            self.send_json(200, {})

    def do_POST(self):
        path = self.path.split("?", 1)[0]
        clen = int(self.headers.get("Content-Length", "0") or "0")
        raw = self.rfile.read(clen) if clen > 0 else b""
        try:
            body = json.loads(raw.decode("utf-8")) if raw else {}
        except Exception:
            body = {}

        with lock:
            if path == "/auth":
                state["stats"]["auth_post_count"] += 1
                if state["reboot_remaining"] > 0:
                    state["reboot_remaining"] -= 1
                    state["stats"]["reboot_503_count"] += 1
                    save_stats_locked()
                    self.send_empty(503)
                    return

                sid = extract_cookie(self.headers.get("Cookie", ""), "NDMSESS")
                if not sid or sid not in state["sessions"]:
                    state["stats"]["cookie_missing_on_post"] += 1
                    state["stats"]["auth_fail_count"] += 1
                    save_stats_locked()
                    self.send_empty(401)
                    return

                sess = state["sessions"][sid]
                login = str(body.get("login", ""))
                pw_hash = str(body.get("password", "")).lower()
                md5_hex = hashlib.md5(
                    f"{login}:{state['realm']}:{state['valid_pass']}".encode("utf-8")
                ).hexdigest().lower()
                expected_sha = hashlib.sha256(
                    f"{sess['challenge']}{md5_hex}".encode("utf-8")
                ).hexdigest().lower()

                if login == state["valid_user"] and pw_hash == expected_sha:
                    sess["authed"] = True
                    state["stats"]["auth_ok_count"] += 1
                    save_stats_locked()
                    self.send_json(200, {}, [("Set-Cookie", f"NDMSESS={sid}; Path=/")])
                    return

                state["stats"]["auth_fail_count"] += 1
                sess["challenge"] = secrets.token_hex(16)
                save_stats_locked()
                self.send_empty(
                    401,
                    [
                        ("X-NDM-Realm", state["realm"]),
                        ("X-NDM-Challenge", sess["challenge"]),
                    ],
                )
                return

            if not self.is_authed_locked():
                self.send_empty(401)
                return

            if path in ("/rci/", "/rci"):
                items = body if isinstance(body, list) else [body]
                results = []
                is_show_log_ok = False
                for item in items:
                    if isinstance(item, dict) and "parse" in item:
                        pcmd = str(item["parse"])
                        res = execute_parse_locked(pcmd)
                        results.append(res)
                        if pcmd == "show log" and not cfg.get("parse_show_log_unsupported"):
                            is_show_log_ok = True
                    else:
                        results.append({})
                blen = self.send_json(200, results, pretty=(is_show_log_ok and bool(cfg.get("pretty_show_log"))))
                if is_show_log_ok:
                    state["stats"]["last_show_log_bytes"] = blen
                    state["last_log_sent_ts"] = time.monotonic()
                save_stats_locked()
                return

            self.send_json(200, {})


class MockFtpHandler(socketserver.StreamRequestHandler):
    def send_line(self, line):
        self.wfile.write((line + "\r\n").encode("utf-8"))
        self.wfile.flush()

    def handle(self):
        user = ""
        authed = False
        cwd = "/"
        pasv_sock = None
        try:
            self.send_line("220 Mock NDMS FTP ready")
            while True:
                raw = self.rfile.readline()
                if not raw:
                    break
                line = raw.decode("utf-8", errors="replace").strip()
                if not line:
                    continue
                cmd, _, arg = line.partition(" ")
                ucmd = cmd.upper()

                if ucmd == "USER":
                    user = arg
                    self.send_line("331 Password required")
                elif ucmd == "PASS":
                    with lock:
                        ok = (user == state["valid_user"] and arg == state["valid_pass"])
                        if ok:
                            state["stats"]["ftp_login_ok"] += 1
                            save_stats_locked()
                    if ok:
                        authed = True
                        self.send_line("230 Logged in")
                    else:
                        self.send_line("530 Login incorrect")
                elif ucmd == "QUIT":
                    self.send_line("221 Goodbye")
                    break
                elif not authed:
                    self.send_line("530 Not logged in")
                elif ucmd == "SYST":
                    self.send_line("215 UNIX Type: L8")
                elif ucmd == "FEAT":
                    self.send_line("211 End")
                elif ucmd == "NOOP":
                    self.send_line("200 OK")
                elif ucmd == "TYPE":
                    self.send_line("200 Type set")
                elif ucmd == "PWD":
                    self.send_line(f'257 "{cwd}"')
                elif ucmd == "EPSV":
                    if pasv_sock:
                        pasv_sock.close()
                    pasv_sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
                    pasv_sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
                    pasv_sock.bind(("127.0.0.1", 0))
                    pasv_sock.listen(1)
                    dport = pasv_sock.getsockname()[1]
                    self.send_line(f"229 Entering Extended Passive Mode (|||{dport}|)")
                elif ucmd == "PASV":
                    if pasv_sock:
                        pasv_sock.close()
                    pasv_sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
                    pasv_sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
                    pasv_sock.bind(("127.0.0.1", 0))
                    pasv_sock.listen(1)
                    dport = pasv_sock.getsockname()[1]
                    self.send_line(f"227 Entering Passive Mode (127,0,0,1,{dport >> 8},{dport & 255})")
                elif ucmd == "CWD":
                    new_path = arg if arg.startswith("/") else (cwd.rstrip("/") + "/" + arg)
                    if new_path == "/":
                        cwd = "/"
                        self.send_line("250 Directory changed")
                    else:
                        target = resolve_ftp_path(new_path)
                        if target and target.is_dir():
                            cwd = new_path
                            self.send_line("250 Directory changed")
                        else:
                            self.send_line("550 Directory not found")
                elif ucmd == "MKD":
                    new_path = arg if arg.startswith("/") else (cwd.rstrip("/") + "/" + arg)
                    target = resolve_ftp_path(new_path)
                    if target:
                        target.mkdir(parents=True, exist_ok=True)
                        self.send_line(f'257 "{new_path}" created')
                    else:
                        self.send_line("550 Cannot create directory")
                elif ucmd in ("LIST", "NLST"):
                    if not pasv_sock:
                        self.send_line("425 Use PASV/EPSV first")
                        continue
                    self.send_line("150 Opening data connection")
                    conn, _ = pasv_sock.accept()
                    try:
                        target = resolve_ftp_path(cwd)
                        if target and target.is_dir():
                            names = [c.name for c in sorted(target.iterdir(), key=lambda x: x.name)]
                            conn.sendall(("\r\n".join(names) + ("\r\n" if names else "")).encode("utf-8"))
                    finally:
                        conn.close()
                        pasv_sock.close()
                        pasv_sock = None
                    self.send_line("226 Transfer complete")
                elif ucmd == "STOR":
                    if not pasv_sock:
                        self.send_line("425 Use PASV/EPSV first")
                        continue
                    new_path = arg if arg.startswith("/") else (cwd.rstrip("/") + "/" + arg)
                    target = resolve_ftp_path(new_path)
                    if not target:
                        self.send_line("550 Invalid target")
                        continue
                    target.parent.mkdir(parents=True, exist_ok=True)
                    self.send_line("150 Ok to send data")
                    conn, _ = pasv_sock.accept()
                    chunks = []
                    try:
                        while True:
                            buf = conn.recv(65536)
                            if not buf:
                                break
                            chunks.append(buf)
                    finally:
                        conn.close()
                        pasv_sock.close()
                        pasv_sock = None
                    data = b"".join(chunks)
                    target.write_bytes(data)
                    with lock:
                        state["stats"]["ftp_stor_files"].append(new_path)
                        save_stats_locked()
                    with ftp_log_path.open("a", encoding="utf-8") as fh:
                        fh.write(f"STOR {new_path} {len(data)}\n")
                    self.send_line("226 Transfer complete")
                elif ucmd == "SIZE":
                    new_path = arg if arg.startswith("/") else (cwd.rstrip("/") + "/" + arg)
                    target = resolve_ftp_path(new_path)
                    if target and target.is_file():
                        self.send_line(f"213 {target.stat().st_size}")
                    else:
                        self.send_line("550 File not found")
                elif ucmd == "MDTM":
                    self.send_line("550 Not available")
                else:
                    self.send_line("502 Command not implemented")
        finally:
            if pasv_sock:
                pasv_sock.close()


class ReusableHttpServer(http.server.ThreadingHTTPServer):
    allow_reuse_address = True
    daemon_threads = True


class ReusableTcpServer(socketserver.ThreadingTCPServer):
    allow_reuse_address = True
    daemon_threads = True


with lock:
    save_stats_locked()

http_srv = ReusableHttpServer(("127.0.0.1", 0), NdmHttpHandler)
http_port = http_srv.server_address[1]

ftp_srv = None
if cfg.get("ftp_enabled", False):
    ftp_srv = ReusableTcpServer(("127.0.0.1", 0), MockFtpHandler)
    ftp_port = ftp_srv.server_address[1]
    t_ftp = threading.Thread(target=ftp_srv.serve_forever, daemon=True)
    t_ftp.start()
else:
    # Reserve and immediately close an ephemeral loopback port so FTP probe gets ECONNREFUSED
    _s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    _s.bind(("127.0.0.1", 0))
    ftp_port = _s.getsockname()[1]
    _s.close()

ports_env_path.write_text(
    f"MOCK_HTTP_PORT={http_port}\nMOCK_FTP_PORT={ftp_port}\n",
    encoding="utf-8",
)

try:
    http_srv.serve_forever()
except KeyboardInterrupt:
    pass
finally:
    http_srv.server_close()
    if ftp_srv:
        ftp_srv.shutdown()
        ftp_srv.server_close()
PYEOF
}

setup_pc_case() {
    _spc_name="$1"
    PC_CASE="${SANDBOX_ROOT}/${_spc_name}"
    PC_BIN="${PC_CASE}/pc_bin"
    PC_LOG="${PC_CASE}/pc_log"
    PC_MOCK="${PC_CASE}/mock_ndms"
    PC_SSH_STATE="${PC_CASE}/ssh_open"
    mkdir -p "$PC_BIN" "$PC_LOG" "$PC_MOCK"
    printf '0\n' > "$PC_SSH_STATE"

    # Mock ssh: reads PC_SSH_STATE (1 = port open, 0 = Connection refused)
    cat > "${PC_BIN}/ssh" <<'EOF'
#!/bin/sh
_open="$(cat "${MOCK_SSH_STATE}" 2>/dev/null || printf 0)"
printf 'SSH_PROBE open=%s args=%s\n' "$_open" "$*" >> "${MOCK_PC_LOG}/ssh.log"
if [ "$_open" = "1" ]; then
    if [ "${MOCK_SSH_AUTH_DENIED:-0}" = "1" ]; then
        echo "root@127.0.0.1: Permission denied (publickey,password)." >&2
        exit 255
    fi
    exit 0
fi
echo "ssh: connect to host 127.0.0.1 port 222: Connection refused" >&2
exit 255
EOF
    chmod 755 "${PC_BIN}/ssh"

    # Transparent curl wrapper: logs every argv (password leak check) and executes real curl
    cat > "${PC_BIN}/curl" <<EOF
#!/bin/sh
printf 'ARGV:' >> "\${MOCK_PC_LOG}/curl_argv.log"
for _a in "\$@"; do
    printf ' [%s]' "\$_a" >> "\${MOCK_PC_LOG}/curl_argv.log"
done
printf '\n' >> "\${MOCK_PC_LOG}/curl_argv.log"
exec "${REAL_CURL_BIN}" "\$@"
EOF
    chmod 755 "${PC_BIN}/curl"

    # Guardrail: --pc-bootstrap-opkg MUST NEVER invoke python3 (macOS Xcode CLT dialog)
    cat > "${PC_BIN}/python3" <<'EOF'
#!/bin/sh
echo "BUG: --pc-bootstrap-opkg must NEVER invoke python3!" >&2
exit 99
EOF
    chmod 755 "${PC_BIN}/python3"
}

start_mock_ndms() {
    _smn_cfg="$1"
    [ -f "${SANDBOX_ROOT}/mock_ndms.py" ] || write_mock_ndms_py
    python3 "${SANDBOX_ROOT}/mock_ndms.py" "$_smn_cfg" "$PC_MOCK" 2>"${PC_LOG}/mock_ndms.err" &
    _smn_pid=$!
    printf '%s\n' "$_smn_pid" > "${PC_CASE}/mock_ndms.pid"
    _smn_w=0
    while [ ! -s "${PC_MOCK}/ports.env" ] && [ "$_smn_w" -lt 50 ]; do
        sleep 0.1
        _smn_w=$((_smn_w + 1))
    done
    [ -s "${PC_MOCK}/ports.env" ] || fail "mock_ndms.py failed to start (stderr: $(cat "${PC_LOG}/mock_ndms.err" 2>/dev/null || true))"
    # shellcheck disable=SC1091
    . "${PC_MOCK}/ports.env"
}

stop_mock_ndms() {
    if [ -f "${PC_CASE}/mock_ndms.pid" ]; then
        _kp="$(cat "${PC_CASE}/mock_ndms.pid" 2>/dev/null || true)"
        case "$_kp" in
            *[!0-9]*|"") ;;
            *) kill "$_kp" 2>/dev/null || true; wait "$_kp" 2>/dev/null || true ;;
        esac
        rm -f "${PC_CASE}/mock_ndms.pid"
    fi
}

make_mock_entware_tar() {
    _met_out="$1"
    _met_src="${PC_CASE}/entware_tar_src"
    mkdir -p "${_met_src}/etc/init.d" "${_met_src}/bin"
    printf '#!/bin/sh\necho mock doinstall\n' > "${_met_src}/etc/init.d/doinstall"
    printf '#!/bin/sh\necho mock install\n' > "${_met_src}/bin/install"
    chmod 755 "${_met_src}/etc/init.d/doinstall" "${_met_src}/bin/install"
    COPYFILE_DISABLE=1 tar -czf "$_met_out" -C "$_met_src" etc/init.d/doinstall bin/install
}

run_pc_bootstrap() {
    PATH="${PC_BIN}:${PATH}" \
    MOCK_SSH_STATE="$PC_SSH_STATE" \
    MOCK_PC_LOG="$PC_LOG" \
    AEGIS_NDM_BASE_URL="http://127.0.0.1:${MOCK_HTTP_PORT}" \
    AEGIS_FTP_PORT="${MOCK_FTP_PORT}" \
    AEGIS_REATTACH_STEP=1 \
    AEGIS_INSTALL_POLL_STEP=1 \
    AEGIS_REBOOT_POLL_STEP=1 \
    AEGIS_MIN_TAR_BYTES=50 \
    sh "$SETUP_SCRIPT" --pc-bootstrap-opkg --host 127.0.0.1 --port 222 "$@"
}

# ===========================================================================
# Scenario 19 (Branch A — :222 already open): exits 0 immediately with 0 /auth calls
# ===========================================================================
setup_pc_case "s19_branch_a_open"
printf '1\n' > "$PC_SSH_STATE"
jq -n --arg sf "$PC_SSH_STATE" '{ssh_state_file:$sf, ftp_enabled:false}' > "${PC_CASE}/cfg.json"
start_mock_ndms "${PC_CASE}/cfg.json"

# 19a: SSH exit 0 (key auth) -> 0 HTTP /auth calls
_rc=0
run_pc_bootstrap >"${PC_CASE}/a1.out" 2>"${PC_CASE}/a1.err" || _rc=$?
assert_eq "$_rc" "0" "Scenario 19a: open :222 must exit 0 (stderr: $(cat "${PC_CASE}/a1.err"))"

# 19b: Dropbear open with password-only auth (Permission denied, exit 255) -> still 0 HTTP /auth calls
_rc=0
MOCK_SSH_AUTH_DENIED=1 run_pc_bootstrap >"${PC_CASE}/a2.out" 2>"${PC_CASE}/a2.err" || _rc=$?
assert_eq "$_rc" "0" "Scenario 19b: Dropbear Permission denied on :222 must exit 0 (stderr: $(cat "${PC_CASE}/a2.err"))"

assert_eq "$(jq -r '.auth_get_count' "${PC_MOCK}/stats.json")" "0" "Scenario 19: must make 0 GET /auth calls when :222 is open"
assert_eq "$(jq -r '.auth_post_count' "${PC_MOCK}/stats.json")" "0" "Scenario 19: must make 0 POST /auth calls when :222 is open"
stop_mock_ndms
pass "Scenario 19 (Branch A): --pc-bootstrap-opkg exited 0 with 0 HTTP /auth calls when :222 already open"

# ===========================================================================
# Scenario 20 (Branch B1 — :222 closed, intact Entware on EXT4 disk):
#              Set-Cookie on 401, picks EXT4-Test: over storage:, preserves S99custom,
#              sends opkg disk + opkg initrc + system configuration save
# ===========================================================================
setup_pc_case "s20_branch_b1_reattach"
jq -n --arg sf "$PC_SSH_STATE" '{
    ssh_state_file: $sf,
    ftp_enabled: true,
    valid_user: "admin",
    valid_pass: "TestB1Pass!2026",
    volumes: {
        "storage:": {type:"V", free:"99319808", fstype:"ubifs", label:"", mounted:"yes"},
        "11112222-3333-4444-5555-666677778888:": {type:"V", free:"133544955904", fstype:"ext4", label:"EXT4-Test", mounted:"yes", uuid:"11112222-3333-4444-5555-666677778888"}
    },
    initial_vfs_files: {
        "EXT4-Test/etc/init.d/rc.unslung": "#!/bin/sh\nexit 0\n",
        "EXT4-Test/etc/init.d/S51dropbear": "#!/bin/sh\nexit 0\n",
        "EXT4-Test/etc/init.d/S99custom": "#!/bin/sh\n# PRESERVE ME\n"
    }
}' > "${PC_CASE}/cfg.json"
start_mock_ndms "${PC_CASE}/cfg.json"

_rc=0
AEGIS_NDM_LOGIN="admin" AEGIS_NDM_PASS="TestB1Pass!2026" \
    run_pc_bootstrap >"${PC_CASE}/out" 2>"${PC_CASE}/err" || _rc=$?
assert_eq "$_rc" "0" "Scenario 20: Branch B1 re-attach must exit 0 (stderr: $(cat "${PC_CASE}/err"))"
assert_eq "$(jq -r '.cookie_missing_on_post' "${PC_MOCK}/stats.json")" "0" "Scenario 20: Set-Cookie on 401 must be captured and sent on POST /auth"
assert_eq "$(jq -r '.auth_ok_count' "${PC_MOCK}/stats.json")" "1" "Scenario 20: challenge-response /auth must succeed once"
assert_eq "$(jq -r '.ftp_stor_files | length' "${PC_MOCK}/stats.json")" "0" "Scenario 20: Branch B1 must NOT upload tarball via FTP"
assert_eq "$(jq -r '.online_install_urls | length' "${PC_MOCK}/stats.json")" "0" "Scenario 20: Branch B1 must NOT trigger online URL install"
assert_file_contains "${PC_MOCK}/vfs/EXT4-Test/etc/init.d/S99custom" "PRESERVE ME" "Scenario 20: existing S99custom must be preserved intact"
assert_file_contains "${PC_MOCK}/rci_commands.log" "opkg disk EXT4-Test:/" "Scenario 20: must pick EXT4-Test:/ over smaller storage:"
assert_file_contains "${PC_MOCK}/rci_commands.log" "opkg initrc /opt/etc/init.d/rc.unslung" "Scenario 20: must persist opkg initrc"
assert_file_contains "${PC_MOCK}/rci_commands.log" "system configuration save" "Scenario 20: must run system configuration save"
assert_file_not_contains "${PC_LOG}/curl_argv.log" "TestB1Pass!2026" "Scenario 20: password must NEVER appear in curl argv"
assert_eq "$(cat "$PC_SSH_STATE")" "1" "Scenario 20: :222 must be open after re-attach"
stop_mock_ndms
pass "Scenario 20 (Branch B1): Set-Cookie 401 auth, picked EXT4-Test: over storage:, preserved S99custom, re-attached and saved"

# ===========================================================================
# Scenario 21 (Branch B2-FTP — :222 closed, clean EXT4 disk, FTP open):
#              mkdir, curl -K FTP upload (0 pass in argv), RCI ls verify,
#              opkg disk unpack poll -> doinstall gone + rc.unslung/S51dropbear + :222 open
# ===========================================================================
setup_pc_case "s21_branch_b2_ftp"
make_mock_entware_tar "${PC_CASE}/aarch64-installer.tar.gz"
jq -n --arg sf "$PC_SSH_STATE" --arg tf "${PC_CASE}/aarch64-installer.tar.gz" '{
    ssh_state_file: $sf,
    ftp_enabled: true,
    rci_show_log_404: true,
    seed_noise_logs: 1200,
    pretty_show_log: true,
    tar_file: $tf,
    valid_user: "admin",
    valid_pass: "TestFtpSecret!99",
    volumes: {
        "storage:": {type:"V", free:"99319808", fstype:"ubifs", label:"", mounted:"yes"},
        "11112222-3333-4444-5555-666677778888:": {type:"V", free:"133544955904", fstype:"ext4", label:"EXT4-Test", mounted:"yes", uuid:"11112222-3333-4444-5555-666677778888"}
    }
}' > "${PC_CASE}/cfg.json"
start_mock_ndms "${PC_CASE}/cfg.json"

_rc=0
AEGIS_NDM_LOGIN="admin" AEGIS_NDM_PASS="TestFtpSecret!99" \
    AEGIS_ENTWARE_URL_OVERRIDE="http://127.0.0.1:${MOCK_HTTP_PORT}/entware/aarch64-installer.tar.gz" \
    AEGIS_INSTALL_TIMEOUT=20 \
    run_pc_bootstrap >"${PC_CASE}/out" 2>"${PC_CASE}/err" || _rc=$?
assert_eq "$_rc" "0" "Scenario 21: Branch B2-FTP must exit 0 (stderr: $(cat "${PC_CASE}/err"))"
assert_file_contains "${PC_MOCK}/rci_commands.log" "mkdir EXT4-Test:/install" "Scenario 21: must run RCI mkdir EXT4-Test:/install"
assert_file_contains "${PC_MOCK}/rci_commands.log" "ls EXT4-Test:/install" "Scenario 21: must verify RCI ls EXT4-Test:/install after FTP upload"
assert_file_contains "${PC_MOCK}/rci_commands.log" "opkg disk EXT4-Test:/" "Scenario 21: must trigger opkg disk EXT4-Test:/"
assert_file_contains "${PC_MOCK}/rci_commands.log" "opkg initrc /opt/etc/init.d/rc.unslung" "Scenario 21: must persist opkg initrc"
assert_file_contains "${PC_MOCK}/rci_commands.log" "system configuration save" "Scenario 21: must save NDMS configuration"
assert_eq "$(jq -r '.ftp_stor_files | length' "${PC_MOCK}/stats.json")" "1" "Scenario 21: must upload 1 tarball via FTP"
assert_file_contains "${PC_CASE}/err" "Журнал роутера:" "Scenario 21: must print router log progress via POST /rci/ parse show log even when GET /rci/show/log 404s"
assert_eq "$(jq -r '.get_show_log_count // 0' "${PC_MOCK}/stats.json")" "0" "Scenario 21: must not fall back to GET /rci/show/log when parse show log succeeds"
_s21_log_bytes="$(jq -r '.last_show_log_bytes // 0' "${PC_MOCK}/stats.json")"
_s21_parse_ms="$(jq -r '.max_show_log_parse_ms // 0' "${PC_MOCK}/stats.json")"
[ "$_s21_log_bytes" -ge 200000 ] || fail "Scenario 21: expected >= 200 KB pretty show log payload, got ${_s21_log_bytes} B"
[ "$_s21_parse_ms" -lt 2000 ] || fail "Scenario 21: pc_print_log_progress on ${_s21_log_bytes} B pretty show log took ${_s21_parse_ms}ms (must be < 2000ms)"
assert_file_contains "${PC_LOG}/curl_argv.log" "[-K]" "Scenario 21: FTP upload must use curl -K config file"
assert_file_not_contains "${PC_LOG}/curl_argv.log" "TestFtpSecret!99" "Scenario 21: FTP/web password must NEVER appear in curl argv"
[ ! -f "${PC_MOCK}/vfs/EXT4-Test/etc/init.d/doinstall" ] || fail "Scenario 21: doinstall must be gone upon completion"
[ -f "${PC_MOCK}/vfs/EXT4-Test/etc/init.d/rc.unslung" ] || fail "Scenario 21: rc.unslung must exist"
[ -f "${PC_MOCK}/vfs/EXT4-Test/etc/init.d/S51dropbear" ] || fail "Scenario 21: S51dropbear must exist"
assert_eq "$(cat "$PC_SSH_STATE")" "1" "Scenario 21: :222 must be open upon completion"
stop_mock_ndms
pass "Scenario 21 (Branch B2-FTP): mkdir, curl -K FTP upload (0 password in argv), RCI ls verify, unpack poll & save passed"

# ===========================================================================
# Scenario 22 (Branch B2-Online — :222 closed, storage: >= 90 MB, FTP closed):
#              triggers native NDMS opkg disk storage:/ <url>, polls until :222 open & saves
# ===========================================================================
setup_pc_case "s22_branch_b2_online"
jq -n --arg sf "$PC_SSH_STATE" '{
    ssh_state_file: $sf,
    ftp_enabled: false,
    parse_show_log_unsupported: true,
    seed_noise_logs: 1200,
    valid_user: "admin",
    valid_pass: "TestOnlinePass!22",
    volumes: {
        "storage:": {type:"V", free:"99319808", fstype:"ubifs", label:"", mounted:"yes"}
    }
}' > "${PC_CASE}/cfg.json"
start_mock_ndms "${PC_CASE}/cfg.json"

_online_url="http://127.0.0.1:${MOCK_HTTP_PORT}/entware/aarch64-installer.tar.gz"
_rc=0
AEGIS_NDM_LOGIN="admin" AEGIS_NDM_PASS="TestOnlinePass!22" \
    AEGIS_ENTWARE_URL_OVERRIDE="$_online_url" \
    AEGIS_INSTALL_TIMEOUT=20 \
    run_pc_bootstrap >"${PC_CASE}/out" 2>"${PC_CASE}/err" || _rc=$?
assert_eq "$_rc" "0" "Scenario 22: Branch B2-Online must exit 0 (stderr: $(cat "${PC_CASE}/err"))"
assert_file_contains "${PC_MOCK}/rci_commands.log" "opkg disk storage:/ ${_online_url}" "Scenario 22: must trigger native NDMS opkg disk storage:/ <url>"
assert_file_contains "${PC_MOCK}/rci_commands.log" "opkg initrc /opt/etc/init.d/rc.unslung" "Scenario 22: must persist opkg initrc"
assert_file_contains "${PC_MOCK}/rci_commands.log" "system configuration save" "Scenario 22: must run system configuration save"
assert_eq "$(jq -r '.online_install_urls[0]' "${PC_MOCK}/stats.json")" "$_online_url" "Scenario 22: mock must record exact online URL"
assert_file_contains "${PC_CASE}/err" "Журнал роутера:" "Scenario 22: must fall back to GET /rci/show/log when parse show log returns error"
[ "$(jq -r '.get_show_log_count // 0' "${PC_MOCK}/stats.json")" -ge 1 ] || fail "Scenario 22: must query GET /rci/show/log fallback"
_s22_log_bytes="$(jq -r '.last_show_log_bytes // 0' "${PC_MOCK}/stats.json")"
_s22_parse_ms="$(jq -r '.max_show_log_parse_ms // 0' "${PC_MOCK}/stats.json")"
[ "$_s22_log_bytes" -ge 200000 ] || fail "Scenario 22: expected >= 200 KB compact show log payload, got ${_s22_log_bytes} B"
[ "$_s22_parse_ms" -lt 2000 ] || fail "Scenario 22: pc_print_log_progress on ${_s22_log_bytes} B compact show log took ${_s22_parse_ms}ms (must be < 2000ms)"
assert_eq "$(cat "$PC_SSH_STATE")" "1" "Scenario 22: :222 must be open upon completion"
stop_mock_ndms
pass "Scenario 22 (Branch B2-Online): native NDMS opkg disk storage:/ <url>, readiness poll & save passed"

# ===========================================================================
# Scenario 23 (Safety & Failure Gates):
#   23a: Wrong password fails with <= 2 /auth attempts (< 5 NDMS lockout threshold)
#   23b: NTFS-only USB + small storage: (< 90 MB) fails with clear ext4 Russian guidance
#   23c: Missing opkg-kmod-netfilter declines non-interactively; AEGIS_AUTO_COMPONENTS=1
#        runs components install + commit, waits for reboot recovery, re-auths & completes
#   23d: Router-side opkg.lock guard waits cleanly when transient /opt/var/lock/opkg.lock clears
# ===========================================================================
# 23a-1: Env wrong password (1 attempt <= 2)
setup_pc_case "s23a_wrong_pass"
jq -n --arg sf "$PC_SSH_STATE" '{
    ssh_state_file: $sf,
    ftp_enabled: false,
    valid_user: "admin",
    valid_pass: "CorrectRouterPass!23"
}' > "${PC_CASE}/cfg.json"
start_mock_ndms "${PC_CASE}/cfg.json"

_rc=0
AEGIS_NDM_LOGIN="admin" AEGIS_NDM_PASS="WrongPassEnv!" \
    run_pc_bootstrap >"${PC_CASE}/e.out" 2>"${PC_CASE}/e.err" || _rc=$?
[ "$_rc" -ne 0 ] || fail "Scenario 23a-1: wrong env password must fail"
_att1="$(jq -r '.auth_post_count' "${PC_MOCK}/stats.json")"
[ "$_att1" -ge 1 ] && [ "$_att1" -le 2 ] || fail "Scenario 23a-1: expected 1..2 POST /auth attempts, got $_att1"
stop_mock_ndms

# 23a-2: Non-env piped stdin feeding 4 wrong attempts -> MUST stop at <= 2 (< 5 lockout)
setup_pc_case "s23a_wrong_pass_interactive"
jq -n --arg sf "$PC_SSH_STATE" '{
    ssh_state_file: $sf,
    ftp_enabled: false,
    valid_user: "admin",
    valid_pass: "CorrectRouterPass!23"
}' > "${PC_CASE}/cfg.json"
start_mock_ndms "${PC_CASE}/cfg.json"

_rc=0
printf 'admin\nWrong1\nadmin\nWrong2\nadmin\nWrong3\nadmin\nWrong4\n' | \
    run_pc_bootstrap >"${PC_CASE}/i.out" 2>"${PC_CASE}/i.err" || _rc=$?
[ "$_rc" -ne 0 ] || fail "Scenario 23a-2: wrong interactive passwords must fail"
_att2="$(jq -r '.auth_post_count' "${PC_MOCK}/stats.json")"
[ "$_att2" -ge 1 ] && [ "$_att2" -le 2 ] || fail "Scenario 23a-2: expected <= 2 POST /auth attempts (< 5 lockout), got $_att2"
stop_mock_ndms

# 23b: NTFS-only USB + small storage: (< 90 MB) -> non-zero + Russian ext4 guidance
setup_pc_case "s23b_ntfs_small_storage"
jq -n --arg sf "$PC_SSH_STATE" '{
    ssh_state_file: $sf,
    ftp_enabled: false,
    valid_user: "admin",
    valid_pass: "TestNtfsPass!23",
    volumes: {
        "storage:": {type:"V", free:"50000000", fstype:"ubifs", label:"", mounted:"yes"},
        "NTFS-USB:": {type:"V", free:"64000000000", fstype:"ntfs", label:"NTFS-USB", mounted:"yes"}
    }
}' > "${PC_CASE}/cfg.json"
start_mock_ndms "${PC_CASE}/cfg.json"

_rc=0
AEGIS_NDM_LOGIN="admin" AEGIS_NDM_PASS="TestNtfsPass!23" \
    run_pc_bootstrap >"${PC_CASE}/out" 2>"${PC_CASE}/err" || _rc=$?
[ "$_rc" -ne 0 ] || fail "Scenario 23b: NTFS-only USB + small storage: must exit non-zero"
assert_file_contains "${PC_CASE}/err" "ext4" "Scenario 23b: error must include ext4 guidance"
assert_file_contains "${PC_CASE}/err" "ntfs" "Scenario 23b: error must mention detected ntfs filesystem"
assert_file_contains "${PC_CASE}/err" "Отформатируйте" "Scenario 23b: error must include clear Russian formatting guidance"
stop_mock_ndms

# 23c: Missing opkg-kmod-netfilter (decline fails; AEGIS_AUTO_COMPONENTS=1 installs, commits, waits for recovery, succeeds)
setup_pc_case "s23c_missing_netfilter"
jq -n --arg sf "$PC_SSH_STATE" '{
    ssh_state_file: $sf,
    ftp_enabled: false,
    valid_user: "admin",
    valid_pass: "TestCompPass!23",
    components: ["base", "opkg", "usb"],
    reboot_polls: 2,
    volumes: {
        "storage:": {type:"V", free:"99319808", fstype:"ubifs", label:"", mounted:"yes"}
    },
    initial_vfs_files: {
        "storage/etc/init.d/rc.unslung": "#!/bin/sh\nexit 0\n",
        "storage/etc/init.d/S51dropbear": "#!/bin/sh\nexit 0\n"
    }
}' > "${PC_CASE}/cfg.json"
start_mock_ndms "${PC_CASE}/cfg.json"

# 23c-1: Declined / non-interactive -> exits non-zero, does NOT send components install
_rc=0
printf 'n\n' | AEGIS_NDM_LOGIN="admin" AEGIS_NDM_PASS="TestCompPass!23" \
    run_pc_bootstrap >"${PC_CASE}/dec.out" 2>"${PC_CASE}/dec.err" || _rc=$?
[ "$_rc" -ne 0 ] || fail "Scenario 23c-1: missing opkg-kmod-netfilter must fail when declined"
assert_file_contains "${PC_CASE}/dec.err" "opkg-kmod-netfilter" "Scenario 23c-1: must name missing opkg-kmod-netfilter"
assert_file_contains "${PC_CASE}/dec.err" "Изменить набор компонентов" "Scenario 23c-1: must include Keenetic Web UI path"
assert_file_not_contains "${PC_MOCK}/rci_commands.log" "components commit" "Scenario 23c-1: must NOT commit components when declined"

# 23c-2: AEGIS_AUTO_COMPONENTS=1 -> components install + commit + waits across reboot 503 + re-auths + exits 0
_rc=0
AEGIS_NDM_LOGIN="admin" AEGIS_NDM_PASS="TestCompPass!23" \
    AEGIS_AUTO_COMPONENTS=1 AEGIS_REBOOT_TIMEOUT=15 \
    run_pc_bootstrap >"${PC_CASE}/auto.out" 2>"${PC_CASE}/auto.err" || _rc=$?
assert_eq "$_rc" "0" "Scenario 23c-2: AEGIS_AUTO_COMPONENTS=1 must install component, wait for recovery & exit 0 (stderr: $(cat "${PC_CASE}/auto.err"))"
assert_file_contains "${PC_MOCK}/rci_commands.log" "components install opkg-kmod-netfilter" "Scenario 23c-2: must send components install opkg-kmod-netfilter"
assert_file_contains "${PC_MOCK}/rci_commands.log" "components commit" "Scenario 23c-2: must send components commit"
_r503="$(jq -r '.reboot_503_count' "${PC_MOCK}/stats.json")"
[ "$_r503" -ge 1 ] || fail "Scenario 23c-2: expected >= 1 reboot 503 poll before recovery, got $_r503"
assert_eq "$(cat "$PC_SSH_STATE")" "1" "Scenario 23c-2: :222 must be open after component recovery & re-attach"
stop_mock_ndms

# 23d: Router-side opkg.lock guard waits cleanly when transient /opt/var/lock/opkg.lock clears
setup_sandbox "s23d_opkg_lock_guard"
mkdir -p "${S_OPT}/var/lock"
printf 'lock\n' > "${S_OPT}/var/lock/opkg.lock"
make_payload_json "${CASE_DIR}/p.json" "device" "hybrid" 0
make_bundle "${CASE_DIR}/p.json" "${CASE_DIR}/b.aegis" "V1"
(
    sleep 2
    rm -f "${S_OPT}/var/lock/opkg.lock"
) &
_unlock_pid=$!
printf '%s\n' "$_unlock_pid" > "${CASE_DIR}/bg_helper.pid"

_rc=0
AEGIS_OPKG_LOCK_WAIT=10 run_setup --lazy --two-phase --stage1 --bundle "${CASE_DIR}/b.aegis" \
    >"${CASE_DIR}/s1.out" 2>"${CASE_DIR}/s1.err" || _rc=$?
wait "$_unlock_pid" 2>/dev/null || true
rm -f "${CASE_DIR}/bg_helper.pid"
assert_eq "$_rc" "0" "Scenario 23d: stage1 must succeed cleanly after transient opkg.lock clears (stderr: $(cat "${CASE_DIR}/s1.err"))"
assert_file_contains "${CASE_DIR}/s1.out" "__AEGIS_STAGE1_OK__" "Scenario 23d: must emit __AEGIS_STAGE1_OK__"
assert_file_contains "${CASE_DIR}/s1.err" "doinstall/opkg.lock" "Scenario 23d: must log waiting for doinstall/opkg.lock"
assert_file_contains "${CASE_DIR}/s1.err" "Entware готов" "Scenario 23d: must confirm Entware ready once lock cleared"
run_setup --commit >/dev/null 2>&1 || true

# 23e: USB label containing spaces ("My USB") with --disk "My USB" falls back to safe UUID (zero CLI arg splitting)
#      and whitespace in AEGIS_ENTWARE_URL_OVERRIDE is rejected immediately
setup_pc_case "s23e_space_label_and_bad_url"
jq -n --arg sf "$PC_SSH_STATE" '{
    ssh_state_file: $sf,
    ftp_enabled: false,
    valid_user: "admin",
    valid_pass: "TestSpacePass!23",
    volumes: {
        "storage:": {type:"V", free:"50000000", fstype:"ubifs", label:"", mounted:"yes"},
        "11112222-3333-4444-5555-666677778888:": {type:"V", free:"133544955904", fstype:"ext4", label:"My USB", mounted:"yes", uuid:"11112222-3333-4444-5555-666677778888"}
    },
    initial_vfs_files: {
        "My USB/etc/init.d/rc.unslung": "#!/bin/sh\nexit 0\n",
        "My USB/etc/init.d/S51dropbear": "#!/bin/sh\nexit 0\n"
    }
}' > "${PC_CASE}/cfg.json"
start_mock_ndms "${PC_CASE}/cfg.json"

_rc=0
(
    AEGIS_NDM_LOGIN="admin" AEGIS_NDM_PASS="TestSpacePass!23" \
        AEGIS_ENTWARE_URL_OVERRIDE="https://bin.entware.net/aarch64.tar.gz evil-arg" \
        run_pc_bootstrap --disk "My USB"
) >"${PC_CASE}/badurl.out" 2>"${PC_CASE}/badurl.err" || _rc=$?
[ "$_rc" -ne 0 ] || fail "Scenario 23e: whitespace in _tar_url must be rejected"
assert_file_not_contains "${PC_MOCK}/rci_commands.log" "opkg disk" "Scenario 23e: bad URL must abort before any opkg disk RCI command"

_rc=0
(
    unset AEGIS_ENTWARE_URL_OVERRIDE || true
    AEGIS_NDM_LOGIN="admin" AEGIS_NDM_PASS="TestSpacePass!23" \
        run_pc_bootstrap --disk "My USB"
) >"${PC_CASE}/out" 2>"${PC_CASE}/err" || _rc=$?
assert_eq "$_rc" "0" "Scenario 23e: --disk 'My USB' must fall back to safe UUID and succeed (stderr: $(cat "${PC_CASE}/err"))"
assert_file_contains "${PC_MOCK}/rci_commands.log" "opkg disk 11112222-3333-4444-5555-666677778888:/" \
    "Scenario 23e: RCI must use safe UUID 11112222-3333-4444-5555-666677778888:/ instead of 'My USB:'"
assert_file_not_contains "${PC_MOCK}/rci_commands.log" "My USB:" \
    "Scenario 23e: unsafe spaced label 'My USB:' must NEVER appear in RCI CLI commands"
assert_eq "$(cat "$PC_SSH_STATE")" "1" "Scenario 23e: :222 must be open after safe UUID re-attach"
stop_mock_ndms

# 23f: HTTP 200 + NDMS RCI JSON {"status":[{"status":"error"}]} on opkg disk aborts immediately (not 150s stall)
setup_pc_case "s23f_rci_http200_error"
jq -n --arg sf "$PC_SSH_STATE" '{
    ssh_state_file: $sf,
    ftp_enabled: false,
    fail_opkg_disk: true,
    valid_user: "admin",
    valid_pass: "TestRciErr!23",
    volumes: {
        "storage:": {type:"V", free:"99319808", fstype:"ubifs", label:"", mounted:"yes"}
    }
}' > "${PC_CASE}/cfg.json"
start_mock_ndms "${PC_CASE}/cfg.json"

_t0="$(date +%s)"
_rc=0
AEGIS_NDM_LOGIN="admin" AEGIS_NDM_PASS="TestRciErr!23" \
    AEGIS_ENTWARE_URL_OVERRIDE="http://127.0.0.1:${MOCK_HTTP_PORT}/entware/aarch64-installer.tar.gz" \
    AEGIS_INSTALL_TIMEOUT=150 \
    run_pc_bootstrap >"${PC_CASE}/out" 2>"${PC_CASE}/err" || _rc=$?
_t1="$(date +%s)"
_el=$((_t1 - _t0))
[ "$_rc" -ne 0 ] || fail "Scenario 23f: HTTP 200 + RCI status=error on opkg disk must fail"
[ "$_el" -lt 15 ] || fail "Scenario 23f: must abort immediately (<15s) instead of waiting 150s (took ${_el}s)"
assert_file_contains "${PC_MOCK}/rci_commands.log" "opkg disk storage:/" "Scenario 23f: must have attempted opkg disk storage:/"
_ls_cnt="$(grep -c -- "^ls storage:/etc/init.d$" "${PC_MOCK}/rci_commands.log" 2>/dev/null || printf 0)"
[ "$_ls_cnt" -le 1 ] || fail "Scenario 23f: must not enter 150s poll loop after RCI opkg disk error (ls count=${_ls_cnt})"
stop_mock_ndms

pass "Scenario 23 (Safety & Failure Gates): <=2 auth lockout guard, NTFS/small-storage ext4 guidance, missing netfilter decline+auto-recovery, opkg.lock wait, space-label UUID fallback & RCI HTTP-200 error fast-abort passed"

# ===========================================================================
# Helpers for Mihomo Scenarios 24-27
# ===========================================================================
make_mihomo_payload_json() {
    _mmp_out="$1"
    _mmp_cfg="$2"
    _mmp_upd="${3:-}"
    if [ -n "$_mmp_upd" ] && [ -f "$_mmp_upd" ]; then
        jq -n \
            --rawfile fcfg "$_mmp_cfg" \
            --rawfile fup "$_mmp_upd" \
            '{
                v: 1,
                core: "mihomo",
                mode: "lazy",
                scope: "device",
                inbound: "hybrid",
                autoUpdate: true,
                autoStart: true,
                pubBase: "https://mock.aegis.test/",
                needSiteDat: false,
                needIpDat: false,
                cron: "17 4 * * *",
                files: {
                    "config.yaml": $fcfg,
                    "aegis-xkeen-update.sh": $fup
                }
            }' > "$_mmp_out"
    else
        jq -n \
            --rawfile fcfg "$_mmp_cfg" \
            --arg fup '#!/bin/sh
echo "mock mihomo aegis-xkeen-update"
' \
            '{
                v: 1,
                core: "mihomo",
                mode: "lazy",
                scope: "device",
                inbound: "hybrid",
                autoUpdate: true,
                autoStart: true,
                pubBase: "https://mock.aegis.test/",
                needSiteDat: false,
                needIpDat: false,
                cron: "17 4 * * *",
                files: {
                    "config.yaml": $fcfg,
                    "aegis-xkeen-update.sh": $fup
                }
            }' > "$_mmp_out"
    fi
}

write_sample_mihomo_yaml() {
    _wmy_out="$1"
    cat > "$_wmy_out" <<'EOF'
tproxy-port: 1181
redir-port: 1182
mixed-port: 7890
allow-lan: true
bind-address: "*"
find-process-mode: "off"
routing-mark: 255
external-controller: "127.0.0.1:9090"
mode: rule
log-level: warning
tun:
  enable: true
dns:
  enable: true
  listen: 0.0.0.0:1053
  nameserver:
    - https://1.1.1.1/dns-query
  nameserver-policy:
    "rule-set:aegis-yandex-domain":
      - 77.88.8.8
      - 77.88.8.1
proxies:
  - name: "NL-Main"
    type: vless
    server: "203.0.113.77"
    port: 443
    uuid: "11111111-2222-3333-4444-555555555555"
    network: tcp
    tls: true
    flow: xtls-rprx-vision
    servername: "example.org"
    reality-opts:
      public-key: "TEST_MIHOMO_PBK_12345"
      short-id: "abcd1234"
proxy-groups:
  - name: PROXY
    type: select
    proxies:
      - "NL-Main"
rule-providers:
  aegis-yandex-domain:
    type: http
    behavior: domain
    format: text
    url: "https://mock.aegis.test/mihomo/yandex-domain.txt"
    path: "./rule-set/aegis-yandex-domain.txt"
    interval: 86400
  aegis-yandex-ip:
    type: http
    behavior: ipcidr
    format: text
    url: "https://mock.aegis.test/mihomo/yandex-ip.txt"
    path: "./rule-set/aegis-yandex-ip.txt"
    interval: 86400
rules:
  - RULE-SET,aegis-yandex-domain,DIRECT
  - RULE-SET,aegis-yandex-ip,DIRECT,no-resolve
  - MATCH,PROXY
EOF
}

# ===========================================================================
# Scenario 24: Fresh core: "mihomo" One-Shot Install
# ===========================================================================
setup_sandbox "s24_fresh_mihomo"
rm -f "${S_OPT}/sbin/xkeen" "${S_OPT}/sbin/xray" "${S_OPT}/sbin/mihomo" "${S_OPT}/sbin/yq" "${S_OPT}/etc/init.d/S05xkeen"
write_sample_mihomo_yaml "${CASE_DIR}/config.yaml"
make_mihomo_payload_json "${CASE_DIR}/p.json" "${CASE_DIR}/config.yaml"
make_bundle "${CASE_DIR}/p.json" "${CASE_DIR}/b.aegis" "V1+GZ"

_rc=0
run_setup --lazy --two-phase --stage1 --bundle "${CASE_DIR}/b.aegis" \
    >"${CASE_DIR}/s1.out" 2>"${CASE_DIR}/s1.err" || _rc=$?
assert_eq "$_rc" "0" "Scenario 24: fresh mihomo --stage1 must exit 0 (stderr: $(cat "${CASE_DIR}/s1.err"))"
assert_file_contains "${CASE_DIR}/s1.out" "__AEGIS_VPN_IP__=198.51.100.42" "Scenario 24: must emit __AEGIS_VPN_IP__"
assert_file_contains "${CASE_DIR}/s1.out" "__AEGIS_STAGE1_OK__" "Scenario 24: must emit __AEGIS_STAGE1_OK__"

# Verify xkeen -i auto cores=mihomo, rule-set pre-staging, mihomo -t, sanitized probe config, 0600 config.yaml, -mtest, Policy0, canary
assert_file_contains "${S_LOG}/xkeen.log" "FG=1 -i auto cores=mihomo mihomo=v1.19.12 geo=off geoipset=off cron=off autostart=off" \
    "Scenario 24: must invoke xkeen -i auto cores=mihomo with stable tag"
assert_file_contains "${S_LOG}/mihomo.log" " -t " "Scenario 24: must dry-run validate with mihomo -t"
[ -s "${S_LOG}/mihomo_probe_config.yaml" ] || fail "Scenario 24: isolated mihomo probe config snapshot missing"
assert_file_not_contains "${S_LOG}/mihomo_probe_config.yaml" "tproxy-port:" "Scenario 24: probe config must strip tproxy-port"
assert_file_not_contains "${S_LOG}/mihomo_probe_config.yaml" "redir-port:" "Scenario 24: probe config must strip redir-port"
assert_file_not_contains "${S_LOG}/mihomo_probe_config.yaml" "routing-mark:" "Scenario 24: probe config must strip routing-mark"
assert_file_not_contains "${S_LOG}/mihomo_probe_config.yaml" "external-controller:" "Scenario 24: probe config must strip external-controller"
assert_file_not_contains "${S_LOG}/mihomo_probe_config.yaml" "rule-providers:" "Scenario 24: probe config must strip rule-providers"
assert_file_not_contains "${S_LOG}/mihomo_probe_config.yaml" "nameserver-policy" "Scenario 24: probe config must strip dns.nameserver-policy"
assert_file_not_contains "${S_LOG}/mihomo_probe_config.yaml" "rule-set:" "Scenario 24: probe config must strip all rule-set: references"
assert_file_not_contains "${S_LOG}/mihomo_probe_config.yaml" "tun:" "Scenario 24: probe config must strip tun"
assert_file_contains "${S_LOG}/mihomo_probe_config.yaml" 'bind-address: "127.0.0.1"' "Scenario 24: probe config must bind 127.0.0.1"
assert_file_contains "${S_LOG}/mihomo_probe_config.yaml" "allow-lan: false" "Scenario 24: probe config must set allow-lan: false"
assert_file_contains "${S_LOG}/mihomo_probe_config.yaml" "enable: false" "Scenario 24: probe config must set dns.enable: false"
assert_file_contains "${S_LOG}/mihomo_probe_config.yaml" "MATCH,PROXY" "Scenario 24: probe config must route MATCH,PROXY"
assert_file_not_contains "${S_LOG}/mihomo_probe_config.yaml" "mixed-port: 7890" "Scenario 24: probe config must use isolated ephemeral mixed-port"
# Verify mock mihomo hard regression guard rejects leftover rule-set: under dns.nameserver-policy when rule-providers is absent
cat > "${CASE_DIR}/bad_probe_dns.yaml" <<'EOF'
mixed-port: 10855
dns:
  enable: false
  nameserver-policy:
    "rule-set:aegis-yandex-domain":
      - 77.88.8.8
proxies:
  - name: "NL-Main"
    type: vless
rules:
  - MATCH,PROXY
EOF
_s24_mh_guard_rc=0
MOCK_STATE="$S_STATE" MOCK_LOG="$S_LOG" "${S_OPT}/sbin/mihomo" -d "$CASE_DIR" -f "${CASE_DIR}/bad_probe_dns.yaml" >/dev/null 2>"${CASE_DIR}/mh_guard.err" || _s24_mh_guard_rc=$?
assert_eq "$_s24_mh_guard_rc" "1" "Scenario 24: mock mihomo must reject config with rule-set: when rule-providers: is absent"
assert_file_contains "${CASE_DIR}/mh_guard.err" "not found rule-set" "Scenario 24: mock mihomo guard must report missing rule-set"
_s24_probe_port="$(sed -n 's/^mixed-port:[[:space:]]*\([0-9][0-9]*\).*/\1/p' "${S_LOG}/mihomo_probe_config.yaml" | head -n 1)"
[ -n "$_s24_probe_port" ] || fail "Scenario 24: probe config must contain numeric mixed-port"
assert_file_contains "${S_LOG}/curl_argv.log" "[--noproxy] [] [--socks5-hostname] [127.0.0.1:${_s24_probe_port}]" \
    "Scenario 24: curl probe must pass --noproxy '' (never '*') with --socks5-hostname 127.0.0.1:${_s24_probe_port}"
# Verify mock curl hard regression guard exits 99 on --noproxy '*' + --socks5-hostname
_s24_guard_rc=0
MOCK_STATE="$S_STATE" MOCK_LOG="$S_LOG" "${S_BIN}/curl" --noproxy '*' --socks5-hostname "127.0.0.1:${_s24_probe_port}" https://cloudflare.com/cdn-cgi/trace >/dev/null 2>"${CASE_DIR}/guard.err" || _s24_guard_rc=$?
assert_eq "$_s24_guard_rc" "99" "Scenario 24: mock curl regression guard must fail with exit 99 on --noproxy '*' + --socks5-hostname"
assert_file_contains "${CASE_DIR}/guard.err" "MOCK_CURL_GUARD" "Scenario 24: mock curl guard must emit clear error"

[ -f "${S_OPT}/etc/mihomo/config.yaml" ] || fail "Scenario 24: /opt/etc/mihomo/config.yaml must be installed"
assert_eq "$(mode_str "${S_OPT}/etc/mihomo/config.yaml")" "-rw-------" "Scenario 24: /opt/etc/mihomo/config.yaml must be 0600"
assert_file_contains "${S_OPT}/etc/mihomo/rule-set/aegis-yandex-domain.txt" "+.yandex.ru" "Scenario 24: rule-set domain file must be staged"
assert_file_contains "${S_OPT}/etc/mihomo/rule-set/aegis-yandex-ip.txt" "77.88.0.0/18" "Scenario 24: rule-set ip file must be staged"
assert_eq "$(mode_str "${S_OPT}/etc/mihomo/rule-set/aegis-yandex-domain.txt")" "-rw-r--r--" "Scenario 24: rule-set file must be 0644"
assert_file_contains "${S_LOG}/mihomo.log" "-t -d ${S_OPT}/etc/mihomo -f ${S_OPT}/etc/mihomo/config.yaml" "Scenario 24: must validate live config directly with mihomo -t"
assert_file_contains "${S_LOG}/ndmc.log" "CMD=ip policy Policy0 permit global ISP" "Scenario 24: must create Policy0"
assert_file_contains "${S_LOG}/ndmc.log" "CMD=ip hotspot host aa:bb:cc:dd:ee:01 policy Policy0" "Scenario 24: must bind caller MAC"
[ -f "${S_TMP}/.aegis-canary-armed" ] || fail "Scenario 24: canary must be armed after --stage1"

_rc=0
run_setup --commit >"${CASE_DIR}/c.out" 2>"${CASE_DIR}/c.err" || _rc=$?
assert_eq "$_rc" "0" "Scenario 24: --commit must exit 0 (stderr: $(cat "${CASE_DIR}/c.err"))"
[ ! -f "${S_TMP}/.aegis-canary-armed" ] || fail "Scenario 24: --commit must disarm canary"
assert_file_contains "${S_OPT}/etc/init.d/S05xkeen" 'name_client="mihomo"' "Scenario 24: S05xkeen must stay on mihomo"
assert_file_contains "${S_LOG}/xkeen.log" "FG=1 -auto on" "Scenario 24: --commit must enable autostart"
assert_eq "$(cat "${S_STATE}/mihomo_running")" "1" "Scenario 24: mihomo must be running"
pass "Scenario 24: Fresh core=mihomo install (-i auto cores=mihomo, rule-set, -t, sanitized probe, 0600 config, -mtest, Policy0, canary, --commit)"

# ===========================================================================
# Scenario 25: Live Core Switch xray <-> mihomo + Dead-Key Fail-Closed Preservation
# ===========================================================================
setup_sandbox "s25_core_switch"
printf '1\n' > "${S_STATE}/xray_running"
printf '0\n' > "${S_STATE}/mihomo_running"
printf '{"sentinel":"live-xray-untouched"}\n' > "${S_OPT}/etc/xray/configs/04_outbounds.json"
chmod 600 "${S_OPT}/etc/xray/configs/04_outbounds.json"
printf '{"Policy0":{"id":"Policy0","description":"xkeen","mark":"ffffd01","table":44}}\n' > "${S_STATE}/policies.json"
printf '{"host":[{"ip":"192.168.1.50","mac":"aa:bb:cc:dd:ee:01","policy":"Policy0"}]}\n' > "${S_STATE}/hotspot.json"

write_sample_mihomo_yaml "${CASE_DIR}/mh_config.yaml"
make_mihomo_payload_json "${CASE_DIR}/p_mh.json" "${CASE_DIR}/mh_config.yaml"
make_bundle "${CASE_DIR}/p_mh.json" "${CASE_DIR}/b_mh.aegis" "V1"

# 25a: Dead-key mihomo bundle fails probe BEFORE stopping live xray or switching S05xkeen
printf '1\n' > "${S_STATE}/probe_fail"
_rc=0
run_setup --lazy --two-phase --stage1 --bundle "${CASE_DIR}/b_mh.aegis" \
    >"${CASE_DIR}/dead.out" 2>"${CASE_DIR}/dead.err" || _rc=$?
[ "$_rc" -ne 0 ] || fail "Scenario 25a: dead-key mihomo bundle must abort"
assert_eq "$(cat "${S_STATE}/xray_running")" "1" "Scenario 25a: live xray must remain running after dead-key mihomo probe failure"
assert_eq "$(cat "${S_STATE}/mihomo_running")" "0" "Scenario 25a: mihomo must remain stopped"
assert_file_contains "${S_OPT}/etc/init.d/S05xkeen" 'name_client="xray"' "Scenario 25a: S05xkeen must stay on xray"
assert_file_not_contains "${S_LOG}/xkeen.log" " -stop" "Scenario 25a: must NOT call xkeen -stop on failed probe"
assert_file_not_contains "${S_LOG}/xkeen.log" " -mihomo" "Scenario 25a: must NOT switch S05xkeen to mihomo on failed probe"
assert_file_not_contains "${S_LOG}/xkeen.log" " -mtest" "Scenario 25a: must NOT call xkeen -mtest on failed probe"
[ ! -f "${S_OPT}/etc/mihomo/config.yaml" ] || fail "Scenario 25a: /opt/etc/mihomo/config.yaml must not be written on failed probe"
assert_file_contains "${S_OPT}/etc/xray/configs/04_outbounds.json" "live-xray-untouched" "Scenario 25a: live Xray config must stay untouched"

# 25b: Valid mihomo bundle switches live xray -> mihomo (exercises -um, -uy, -mihomo, -mtest, --commit)
printf '0\n' > "${S_STATE}/probe_fail"
printf '1\n' > "${S_STATE}/um_skip_yq"
rm -f "${S_OPT}/sbin/mihomo" "${S_OPT}/sbin/yq"
: > "${S_LOG}/xkeen.log"
_rc=0
run_setup --lazy --two-phase --stage1 --bundle "${CASE_DIR}/b_mh.aegis" \
    >"${CASE_DIR}/mh_s1.out" 2>"${CASE_DIR}/mh_s1.err" || _rc=$?
assert_eq "$_rc" "0" "Scenario 25b: xray->mihomo --stage1 must exit 0 (stderr: $(cat "${CASE_DIR}/mh_s1.err"))"
run_setup --commit >"${CASE_DIR}/mh_c.out" 2>"${CASE_DIR}/mh_c.err" \
    || fail "Scenario 25b: xray->mihomo --commit failed: $(cat "${CASE_DIR}/mh_c.err")"
assert_file_contains "${S_LOG}/xkeen.log" "FG=1 -um v1.19.12" "Scenario 25b: must invoke xkeen -um"
assert_file_contains "${S_LOG}/xkeen.log" "FG=1 -uy" "Scenario 25b: must invoke xkeen -uy when yq missing after -um"
assert_file_contains "${S_LOG}/xkeen.log" "FG=1 -mihomo" "Scenario 25b: must invoke xkeen -mihomo"
assert_file_contains "${S_LOG}/mihomo.log" "-t -d ${S_OPT}/etc/mihomo -f ${S_OPT}/etc/mihomo/config.yaml" "Scenario 25b: must validate live config directly with mihomo -t"
assert_file_contains "${S_OPT}/etc/init.d/S05xkeen" 'name_client="mihomo"' "Scenario 25b: S05xkeen must switch to mihomo"
assert_eq "$(cat "${S_STATE}/mihomo_running")" "1" "Scenario 25b: mihomo must be running"
assert_eq "$(cat "${S_STATE}/xray_running")" "0" "Scenario 25b: xray must be stopped"

# 25c: Valid xray bundle switches live mihomo -> xray (exercises -ux, -xray, -xtest, --commit)
sleep 1
rm -f "${S_OPT}/sbin/xray"
: > "${S_LOG}/xkeen.log"
make_payload_json "${CASE_DIR}/p_xr.json" "device" "hybrid" 0
jq '.core = "xray"' "${CASE_DIR}/p_xr.json" > "${CASE_DIR}/p_xr2.json"
make_bundle "${CASE_DIR}/p_xr2.json" "${CASE_DIR}/b_xr.aegis" "V1"
_rc=0
run_setup --lazy --two-phase --stage1 --bundle "${CASE_DIR}/b_xr.aegis" \
    >"${CASE_DIR}/xr_s1.out" 2>"${CASE_DIR}/xr_s1.err" || _rc=$?
assert_eq "$_rc" "0" "Scenario 25c: mihomo->xray --stage1 must exit 0 (stderr: $(cat "${CASE_DIR}/xr_s1.err"))"
run_setup --commit >"${CASE_DIR}/xr_c.out" 2>"${CASE_DIR}/xr_c.err" \
    || fail "Scenario 25c: mihomo->xray --commit failed: $(cat "${CASE_DIR}/xr_c.err")"
assert_file_contains "${S_LOG}/xkeen.log" "FG=1 -ux v25.3.6" "Scenario 25c: must invoke xkeen -ux when xray binary is absent"
assert_file_contains "${S_LOG}/xkeen.log" "FG=1 -xray" "Scenario 25c: must invoke xkeen -xray"
assert_file_contains "${S_LOG}/xray.log" "run -test -confdir ${S_OPT}/etc/xray/configs" "Scenario 25c: must validate live config directly with xray run -test"
assert_file_contains "${S_OPT}/etc/init.d/S05xkeen" 'name_client="xray"' "Scenario 25c: S05xkeen must switch back to xray"
assert_eq "$(cat "${S_STATE}/xray_running")" "1" "Scenario 25c: xray must be running"
assert_eq "$(cat "${S_STATE}/mihomo_running")" "0" "Scenario 25c: mihomo must be stopped"
pass "Scenario 25: Dead-key fail-closed preservation + bidirectional live core switch (xray -> mihomo -> xray) passed"

# ===========================================================================
# Scenario 26: Rollback Across Core Switch & aegis-xkeen-diag Mihomo Redaction
# ===========================================================================
setup_sandbox "s26_rollback_and_diag"
printf '1\n' > "${S_STATE}/xray_running"
printf '0\n' > "${S_STATE}/mihomo_running"
printf '{"sentinel":"orig-xray-outbounds-26"}\n' > "${S_OPT}/etc/xray/configs/04_outbounds.json"
chmod 600 "${S_OPT}/etc/xray/configs/04_outbounds.json"
printf '{"sentinel":"orig-xray-routing-26"}\n' > "${S_OPT}/etc/xray/configs/05_routing.json"
ORIG_26_OUTB_SHA="$(sha256_of "${S_OPT}/etc/xray/configs/04_outbounds.json")"
ORIG_26_ROUT_SHA="$(sha256_of "${S_OPT}/etc/xray/configs/05_routing.json")"
printf '{"Policy0":{"id":"Policy0","description":"xkeen","mark":"ffffd01","table":44}}\n' > "${S_STATE}/policies.json"
printf '{"host":[{"ip":"192.168.1.50","mac":"aa:bb:cc:dd:ee:01","policy":"Policy0"}]}\n' > "${S_STATE}/hotspot.json"

cat > "${CASE_DIR}/secret_mh.yaml" <<'EOF'
tproxy-port: 1181
redir-port: 1182
mixed-port: 7890
allow-lan: true
bind-address: "*"
find-process-mode: "off"
routing-mark: 255
mode: rule
dns:
  enable: true
  listen: 0.0.0.0:1053
  nameserver:
    - https://1.1.1.1/dns-query
  nameserver-policy:
    "rule-set:aegis-yandex-domain":
      - 77.88.8.8
      - 77.88.8.1
proxies:
  - name: "VLESS-Secret"
    type: vless
    server: "mihomo-vps.secret.example"
    port: 443
    uuid: "22222222-3333-4444-8555-666666666666"
    network: tcp
    tls: true
    servername: "sni-mh.secret.example"
    reality-opts:
      public-key: "MIHOMO_REALITY_PBK_SECRET_999"
      short-id: "beefcafe"
  - name: "HY2-Secret"
    type: hysteria2
    server: "hy2-vps.secret.example"
    port: 8443
    password: "MIHOMO_HY2_PASS_SECRET_888"
    obfs: salamander
    obfs-password: "MIHOMO_OBFS_PASS_777"
proxy-providers:
  sub-1:
    type: http
    url: "https://sub.secret.example/api/v1/client/subscribe?token=SUB_SECRET_TOK_666"
    path: "./proxies/sub-1.yaml"
    interval: 3600
proxy-groups:
  - name: PROXY
    type: select
    proxies:
      - "VLESS-Secret"
      - "HY2-Secret"
    use:
      - sub-1
rule-providers:
  aegis-yandex-domain:
    type: http
    behavior: domain
    format: text
    url: "https://mock.aegis.test/mihomo/yandex-domain.txt"
    path: "./rule-set/aegis-yandex-domain.txt"
    interval: 86400
rules:
  - RULE-SET,aegis-yandex-domain,DIRECT
  - MATCH,PROXY
EOF

cat > "${S_STATE}/seed_probe_provider" <<'EOF'
proxies:
  - name: "Probe-Cached-Node"
    type: vless
    server: "probe-cached.secret.example"
    port: 443
    uuid: "33333333-4444-4555-8666-777777777777"
    servername: "probe-sni.secret.example"
EOF

make_mihomo_payload_json "${CASE_DIR}/p_mh26.json" "${CASE_DIR}/secret_mh.yaml"
make_bundle "${CASE_DIR}/p_mh26.json" "${CASE_DIR}/b_mh26.aegis" "V1"
run_setup --lazy --two-phase --stage1 --bundle "${CASE_DIR}/b_mh26.aegis" >/dev/null 2>"${CASE_DIR}/s1.err" \
    || fail "Scenario 26a: xray->mihomo stage1 failed: $(cat "${CASE_DIR}/s1.err")"
run_setup --commit >/dev/null 2>"${CASE_DIR}/c.err" \
    || fail "Scenario 26a: xray->mihomo commit failed: $(cat "${CASE_DIR}/c.err")"

assert_eq "$(jq -r '.previous_core' "${S_OPT}/backups/aegis-xkeen/latest/manifest.json")" "xray" \
    "Scenario 26a: manifest must record previous_core=xray"
assert_eq "$(jq -r '.had_mihomo_cfg' "${S_OPT}/backups/aegis-xkeen/latest/manifest.json")" "false" \
    "Scenario 26a: manifest must record had_mihomo_cfg=false"
[ -f "${S_OPT}/etc/mihomo/proxies/probe-sub.yaml" ] \
    || fail "Scenario 26a: probe-fetched proxies/probe-sub.yaml must be handed off to /opt/etc/mihomo/proxies/"
assert_eq "$(mode_str "${S_OPT}/etc/mihomo/proxies/probe-sub.yaml")" "-rw-------" \
    "Scenario 26a: handed-off proxies/probe-sub.yaml must have 0600 permissions"

# Seed subscription provider caches (YAML + raw base64 URI list) and Mihomo error.log containing all synthetic secrets
cat > "${S_OPT}/etc/mihomo/proxies/sub-1.yaml" <<'EOF'
proxies:
  - name: "Sub-Node-YAML"
    type: hysteria2
    server: "sub-node.secret.example"
    port: 443
    password: "SUB_NODE_PASS_SECRET_555"
    sni: "sub-sni.secret.example"
    obfs-password: "SUB_NODE_OBFS_SECRET_444"
EOF
chmod 600 "${S_OPT}/etc/mihomo/proxies/sub-1.yaml"

printf 'vless://44444444-5555-4666-8777-888888888888@b64-node.secret.example:443?security=reality&sni=b64-sni.secret.example&pbk=B64_SUB_PBK_SECRET_333#B64Node\n' \
    | base64 > "${S_OPT}/etc/mihomo/proxies/sub-b64.yaml"
chmod 600 "${S_OPT}/etc/mihomo/proxies/sub-b64.yaml"

cat > "${S_OPT}/var/log/mihomo/error.log" <<'EOF'
level=warning msg="dial mihomo-vps.secret.example:443 uuid=22222222-3333-4444-8555-666666666666 pbk=MIHOMO_REALITY_PBK_SECRET_999 sid=beefcafe"
level=warning msg="dial hy2-vps.secret.example:8443 password=MIHOMO_HY2_PASS_SECRET_888 obfs-password=MIHOMO_OBFS_PASS_777"
level=warning msg="fetch https://sub.secret.example/api/v1/client/subscribe?token=SUB_SECRET_TOK_666 sni=sni-mh.secret.example"
level=warning msg="dial tcp sub-node.secret.example:443: i/o timeout sni=sub-sni.secret.example pass=SUB_NODE_PASS_SECRET_555 obfs=SUB_NODE_OBFS_SECRET_444"
level=warning msg="dial tcp probe-cached.secret.example:443: timeout sni=probe-sni.secret.example"
level=warning msg="dial tcp b64-node.secret.example:443: timeout sni=b64-sni.secret.example pbk=B64_SUB_PBK_SECRET_333"
EOF

PATH="${S_BIN}:${PATH}" MOCK_STATE="$S_STATE" MOCK_LOG="$S_LOG" \
    "${S_OPT}/bin/aegis-xkeen-diag" > "${CASE_DIR}/diag.out" 2>"${CASE_DIR}/diag.err" \
    || fail "Scenario 26a: aegis-xkeen-diag failed: $(cat "${CASE_DIR}/diag.err")"

assert_file_contains "${CASE_DIR}/diag.out" "active_core: mihomo" "Scenario 26a: diag must report active_core: mihomo"
assert_file_contains "${CASE_DIR}/diag.out" "mihomo_pid: 43434" "Scenario 26a: diag must report running mihomo_pid"
assert_file_contains "${CASE_DIR}/diag.out" "[REDACTED]" "Scenario 26a: diag must emit [REDACTED] markers"
for _msec in \
    "22222222-3333-4444-8555-666666666666" \
    "MIHOMO_REALITY_PBK_SECRET_999" \
    "beefcafe" \
    "mihomo-vps.secret.example" \
    "sni-mh.secret.example" \
    "hy2-vps.secret.example" \
    "MIHOMO_HY2_PASS_SECRET_888" \
    "MIHOMO_OBFS_PASS_777" \
    "sub.secret.example" \
    "SUB_SECRET_TOK_666" \
    "sub-node.secret.example" \
    "sub-sni.secret.example" \
    "SUB_NODE_PASS_SECRET_555" \
    "SUB_NODE_OBFS_SECRET_444" \
    "probe-cached.secret.example" \
    "probe-sni.secret.example" \
    "b64-node.secret.example" \
    "b64-sni.secret.example" \
    "B64_SUB_PBK_SECRET_333" \
    "SUPER_SECRET_RCI_TOKEN_999"
do
    assert_file_not_contains "${CASE_DIR}/diag.out" "$_msec" "Scenario 26a: Mihomo secret leaked in aegis-xkeen-diag: $_msec"
done

# Rollback back across core switch (mihomo -> xray) when had_mihomo_cfg == false
: > "${S_LOG}/xkeen.log"
PATH="${S_BIN}:${PATH}" MOCK_STATE="$S_STATE" MOCK_LOG="$S_LOG" \
    "${S_OPT}/bin/aegis-xkeen-rollback" > "${CASE_DIR}/rb.out" 2>"${CASE_DIR}/rb.err" \
    || fail "Scenario 26a: aegis-xkeen-rollback failed: $(cat "${CASE_DIR}/rb.err")"

assert_file_contains "${S_OPT}/etc/init.d/S05xkeen" 'name_client="xray"' "Scenario 26a: rollback must switch S05xkeen back to xray"
assert_eq "$(sha256_of "${S_OPT}/etc/xray/configs/04_outbounds.json")" "$ORIG_26_OUTB_SHA" "Scenario 26a: rollback must restore Xray 04_outbounds.json"
assert_eq "$(sha256_of "${S_OPT}/etc/xray/configs/05_routing.json")" "$ORIG_26_ROUT_SHA" "Scenario 26a: rollback must restore Xray 05_routing.json"
[ ! -f "${S_OPT}/etc/mihomo/config.yaml" ] || fail "Scenario 26a: rollback must remove newly created /opt/etc/mihomo/config.yaml when had_mihomo_cfg=false"
assert_file_contains "${S_LOG}/xkeen.log" "FG=1 -xray" "Scenario 26a: rollback must invoke xkeen -xray"
assert_file_contains "${S_LOG}/xray.log" "run -test -confdir ${S_OPT}/etc/xray/configs" "Scenario 26a: rollback must validate restored Xray directly with xray run -test"
assert_file_contains "${S_LOG}/xkeen.log" "FG=1 -start" "Scenario 26a: rollback must restart Xray via xkeen -start"
assert_eq "$(cat "${S_STATE}/xray_running")" "1" "Scenario 26a: xray must be running after rollback"
assert_eq "$(cat "${S_STATE}/mihomo_running")" "0" "Scenario 26a: mihomo must be stopped after rollback"

# 26b: Rollback when had_mihomo_cfg == true restores prior Mihomo config byte-for-byte with 0600 & restarts mihomo
sleep 1
mkdir -p "${S_OPT}/etc/mihomo/rule-set"
cp -p "${CASE_DIR}/secret_mh.yaml" "${S_OPT}/etc/mihomo/config.yaml"
chmod 600 "${S_OPT}/etc/mihomo/config.yaml"
ORIG_26B_MH_SHA="$(sha256_of "${S_OPT}/etc/mihomo/config.yaml")"
sed 's/^name_client=.*/name_client="mihomo"/' "${S_OPT}/etc/init.d/S05xkeen" > "${S_OPT}/etc/init.d/S05xkeen.tmp"
mv -f "${S_OPT}/etc/init.d/S05xkeen.tmp" "${S_OPT}/etc/init.d/S05xkeen"
chmod 755 "${S_OPT}/etc/init.d/S05xkeen"
printf '0\n' > "${S_STATE}/xray_running"
printf '1\n' > "${S_STATE}/mihomo_running"

make_payload_json "${CASE_DIR}/p_xr26b.json" "device" "hybrid" 0
make_bundle "${CASE_DIR}/p_xr26b.json" "${CASE_DIR}/b_xr26b.aegis" "V1"
run_setup --lazy --two-phase --stage1 --bundle "${CASE_DIR}/b_xr26b.aegis" >/dev/null 2>"${CASE_DIR}/s1b.err" \
    || fail "Scenario 26b: mihomo->xray stage1 failed: $(cat "${CASE_DIR}/s1b.err")"
run_setup --commit >/dev/null 2>"${CASE_DIR}/cb.err" \
    || fail "Scenario 26b: mihomo->xray commit failed: $(cat "${CASE_DIR}/cb.err")"
assert_eq "$(jq -r '.previous_core' "${S_OPT}/backups/aegis-xkeen/latest/manifest.json")" "mihomo" \
    "Scenario 26b: manifest must record previous_core=mihomo"
assert_eq "$(jq -r '.had_mihomo_cfg' "${S_OPT}/backups/aegis-xkeen/latest/manifest.json")" "true" \
    "Scenario 26b: manifest must record had_mihomo_cfg=true"

: > "${S_LOG}/xkeen.log"
PATH="${S_BIN}:${PATH}" MOCK_STATE="$S_STATE" MOCK_LOG="$S_LOG" \
    "${S_OPT}/bin/aegis-xkeen-rollback" > "${CASE_DIR}/rbb.out" 2>"${CASE_DIR}/rbb.err" \
    || fail "Scenario 26b: rollback back to mihomo failed: $(cat "${CASE_DIR}/rbb.err")"
assert_file_contains "${S_OPT}/etc/init.d/S05xkeen" 'name_client="mihomo"' "Scenario 26b: rollback must switch S05xkeen back to mihomo"
assert_eq "$(sha256_of "${S_OPT}/etc/mihomo/config.yaml")" "$ORIG_26B_MH_SHA" "Scenario 26b: rollback must restore prior mihomo config byte-for-byte"
assert_eq "$(mode_str "${S_OPT}/etc/mihomo/config.yaml")" "-rw-------" "Scenario 26b: restored mihomo config must be 0600"
assert_file_contains "${S_LOG}/xkeen.log" "FG=1 -mihomo" "Scenario 26b: rollback must invoke xkeen -mihomo"
assert_file_contains "${S_LOG}/mihomo.log" "-t -d ${S_OPT}/etc/mihomo -f ${S_OPT}/etc/mihomo/config.yaml" "Scenario 26b: rollback must validate restored mihomo directly with mihomo -t"
assert_file_contains "${S_LOG}/xkeen.log" "FG=1 -start" "Scenario 26b: rollback must restart mihomo via xkeen -start"
assert_eq "$(cat "${S_STATE}/mihomo_running")" "1" "Scenario 26b: mihomo must be running after rollback"
pass "Scenario 26: aegis-xkeen-diag redacted all Mihomo secrets & bidirectional rollback restored core + configs (had_mihomo_cfg false & true)"

# ===========================================================================
# Scenario 27: Path-Traversal Rejection in Mihomo rule-providers + Dual-Core Updater
# ===========================================================================
setup_sandbox "s27_traversal_and_updater"
printf '{"Policy0":{"id":"Policy0","description":"xkeen","mark":"ffffd01","table":44}}\n' > "${S_STATE}/policies.json"
printf '{"host":[{"ip":"192.168.1.50","mac":"aa:bb:cc:dd:ee:01","policy":"Policy0"}]}\n' > "${S_STATE}/hotspot.json"

# 27a: Malicious rule-providers path ../../etc/evil rejected before touching /opt/etc/mihomo
cat > "${CASE_DIR}/evil_mh.yaml" <<'EOF'
tproxy-port: 1181
redir-port: 1182
mixed-port: 7890
proxies:
  - name: "NL-Main"
    type: vless
    server: "203.0.113.77"
    port: 443
    uuid: "11111111-2222-3333-4444-555555555555"
proxy-groups:
  - name: PROXY
    type: select
    proxies:
      - "NL-Main"
rule-providers:
  evil-prov:
    type: http
    behavior: domain
    format: text
    url: "https://mock.aegis.test/mihomo/yandex-domain.txt"
    path: "../../etc/evil"
rules:
  - MATCH,PROXY
EOF
make_mihomo_payload_json "${CASE_DIR}/p_evil.json" "${CASE_DIR}/evil_mh.yaml"
make_bundle "${CASE_DIR}/p_evil.json" "${CASE_DIR}/b_evil.aegis" "V1"

_rc=0
run_setup --lazy --two-phase --stage1 --bundle "${CASE_DIR}/b_evil.aegis" \
    >"${CASE_DIR}/evil.out" 2>"${CASE_DIR}/evil.err" || _rc=$?
[ "$_rc" -ne 0 ] || fail "Scenario 27a: ../../etc/evil rule-provider path must be rejected"
assert_file_contains "${CASE_DIR}/evil.err" "rule-provider" "Scenario 27a: error must mention rejected rule-provider path"
[ ! -f "${S_OPT}/etc/mihomo/config.yaml" ] || fail "Scenario 27a: /opt/etc/mihomo/config.yaml must NOT be created on traversal"
[ ! -e "${S_OPT}/etc/evil" ] || fail "Scenario 27a: traversal target must NOT be created"
assert_file_not_contains "${S_LOG}/xkeen.log" " -mihomo" "Scenario 27a: must NOT switch core on traversal rejection"
assert_file_not_contains "${S_LOG}/xkeen.log" " -start" "Scenario 27a: must NOT start xkeen on traversal rejection"

# 27b: Generated aegis-xkeen-update.sh atomically refreshes rule-set/*.txt when /opt/etc/mihomo/config.yaml is present
node -e '
const fs = require("node:fs");
const vm = require("node:vm");
const ctx = { window: {}, globalThis: null, TextEncoder, TextDecoder, btoa, atob };
ctx.globalThis = ctx;
vm.runInNewContext(fs.readFileSync(process.argv[1], "utf8"), ctx);
const cfg = ctx.window.AegisCfg;
const parsed = cfg.parseProxyUri("vless://11111111-2222-4333-8444-555555555555@203.0.113.77:443?type=tcp&security=reality&flow=xtls-rprx-vision&pbk=TEST_MIHOMO_PBK_12345&sid=abcd1234&sni=example.org#NL");
const one = cfg.buildXkeenMihomoOneshot({ nodes: [parsed.node], lists: ["yandex"], act: "direct", pubBase: "https://mock.aegis.test/" });
const unpacked = cfg.unpackXkeenBundle(one.bundle.text);
process.stdout.write(unpacked.payload.files["aegis-xkeen-update.sh"]);
' "${REPO_ROOT}/configurator.js" > "${CASE_DIR}/real_update.sh"

sh -n "${CASE_DIR}/real_update.sh" || fail "Scenario 27b: generated aegis-xkeen-update.sh failed sh -n"
bash --posix -n "${CASE_DIR}/real_update.sh" || fail "Scenario 27b: generated aegis-xkeen-update.sh failed bash --posix -n"
if command -v shellcheck >/dev/null 2>&1; then
    shellcheck -s sh "${CASE_DIR}/real_update.sh" || fail "Scenario 27b: generated aegis-xkeen-update.sh failed shellcheck -s sh"
fi

write_sample_mihomo_yaml "${CASE_DIR}/good_mh.yaml"
make_mihomo_payload_json "${CASE_DIR}/p_good.json" "${CASE_DIR}/good_mh.yaml" "${CASE_DIR}/real_update.sh"
make_bundle "${CASE_DIR}/p_good.json" "${CASE_DIR}/b_good.aegis" "V1"
run_setup --lazy --two-phase --stage1 --bundle "${CASE_DIR}/b_good.aegis" >/dev/null 2>"${CASE_DIR}/s1.err" \
    || fail "Scenario 27b: valid mihomo stage1 failed: $(cat "${CASE_DIR}/s1.err")"
run_setup --commit >/dev/null 2>"${CASE_DIR}/c.err" \
    || fail "Scenario 27b: valid mihomo commit failed: $(cat "${CASE_DIR}/c.err")"
[ -x "${S_OPT}/bin/aegis-xkeen-update.sh" ] || fail "Scenario 27b: aegis-xkeen-update.sh must be installed executable"

# Update remote rule-set content and execute installed aegis-xkeen-update.sh
printf '+.yandex.ru\n+.ya.ru\n+.updated-v2.yandex.ru\n' > "${S_STATE}/remote/mihomo/yandex-domain.txt"
: > "${S_LOG}/xkeen.log"
_rc=0
PATH="${S_BIN}:${PATH}" MOCK_STATE="$S_STATE" MOCK_LOG="$S_LOG" \
    AEGIS_OPT="$S_OPT" AEGIS_TMP="$S_TMP" \
    "${S_OPT}/bin/aegis-xkeen-update.sh" >"${CASE_DIR}/upd1.out" 2>"${CASE_DIR}/upd1.err" || _rc=$?
assert_eq "$_rc" "0" "Scenario 27b: aegis-xkeen-update.sh refresh must exit 0 (stderr: $(cat "${CASE_DIR}/upd1.err"))"
assert_file_contains "${S_OPT}/etc/mihomo/rule-set/aegis-yandex-domain.txt" "+.updated-v2.yandex.ru" \
    "Scenario 27b: rule-set/aegis-yandex-domain.txt must be atomically refreshed"
assert_eq "$(mode_str "${S_OPT}/etc/mihomo/rule-set/aegis-yandex-domain.txt")" "-rw-r--r--" \
    "Scenario 27b: refreshed rule-set file must be 0644"
assert_file_contains "${S_LOG}/xkeen.log" "FG=1 -restart" "Scenario 27b: updater must restart xkeen once when rule-set changed"
_tmp_left="$(find "${S_OPT}/etc/mihomo/rule-set" -name '*.tmp.*' 2>/dev/null || true)"
assert_eq "$_tmp_left" "" "Scenario 27b: no leftover atomic .tmp files allowed in rule-set/"

# Second run with identical remote content must be a no-op (0 restarts)
: > "${S_LOG}/xkeen.log"
_rc=0
PATH="${S_BIN}:${PATH}" MOCK_STATE="$S_STATE" MOCK_LOG="$S_LOG" \
    AEGIS_OPT="$S_OPT" AEGIS_TMP="$S_TMP" \
    "${S_OPT}/bin/aegis-xkeen-update.sh" >"${CASE_DIR}/upd2.out" 2>"${CASE_DIR}/upd2.err" || _rc=$?
assert_eq "$_rc" "0" "Scenario 27b: idempotent second updater run must exit 0 (stderr: $(cat "${CASE_DIR}/upd2.err"))"
assert_file_not_contains "${S_LOG}/xkeen.log" "-restart" "Scenario 27b: unchanged rule-set must NOT trigger xkeen -restart"

# Dual-core refresh: when both Xray .dat and Mihomo rule-set change, refresh both atomically with a single restart
mkdir -p "${S_OPT}/etc/xray/dat"
printf 'OLD-SITE-DAT\n' > "${S_OPT}/etc/xray/dat/aegis-site.dat"
printf 'MOCK-AEGIS-SITE-DAT-V2\n' > "${S_STATE}/remote/aegis-site.dat"
sha256_of "${S_STATE}/remote/aegis-site.dat" > "${S_STATE}/remote/aegis-site.dat.sha256"
printf '+.yandex.ru\n+.ya.ru\n+.updated-v3.yandex.ru\n' > "${S_STATE}/remote/mihomo/yandex-domain.txt"
: > "${S_LOG}/xkeen.log"
_rc=0
PATH="${S_BIN}:${PATH}" MOCK_STATE="$S_STATE" MOCK_LOG="$S_LOG" \
    AEGIS_OPT="$S_OPT" AEGIS_TMP="$S_TMP" \
    "${S_OPT}/bin/aegis-xkeen-update.sh" >"${CASE_DIR}/upd_dual.out" 2>"${CASE_DIR}/upd_dual.err" || _rc=$?
assert_eq "$_rc" "0" "Scenario 27b: dual-core updater run must exit 0 (stderr: $(cat "${CASE_DIR}/upd_dual.err"))"
assert_file_contains "${S_OPT}/etc/xray/dat/aegis-site.dat" "MOCK-AEGIS-SITE-DAT-V2" \
    "Scenario 27b: dual-core updater must refresh Xray aegis-site.dat"
assert_file_contains "${S_OPT}/etc/mihomo/rule-set/aegis-yandex-domain.txt" "+.updated-v3.yandex.ru" \
    "Scenario 27b: dual-core updater must refresh Mihomo rule-set/aegis-yandex-domain.txt"
_dual_restarts="$(grep -c -- "FG=1 -restart" "${S_LOG}/xkeen.log" 2>/dev/null || printf 0)"
assert_eq "$_dual_restarts" "1" "Scenario 27b: dual-core updater must restart xkeen exactly once"

# Updater must also skip traversal rule-provider paths cleanly
cat > "${S_OPT}/etc/mihomo/config.yaml" <<'EOF'
rule-providers:
  evil-upd:
    type: http
    url: "https://mock.aegis.test/mihomo/yandex-domain.txt"
    path: "../../etc/evil_upd"
EOF
chmod 600 "${S_OPT}/etc/mihomo/config.yaml"
_rc=0
PATH="${S_BIN}:${PATH}" MOCK_STATE="$S_STATE" MOCK_LOG="$S_LOG" \
    AEGIS_OPT="$S_OPT" AEGIS_TMP="$S_TMP" \
    "${S_OPT}/bin/aegis-xkeen-update.sh" >"${CASE_DIR}/upd3.out" 2>"${CASE_DIR}/upd3.err" || _rc=$?
assert_eq "$_rc" "0" "Scenario 27b: updater must skip traversal path cleanly"
assert_file_contains "${CASE_DIR}/upd3.err" "пропуск небезопасного пути" "Scenario 27b: updater must warn on skipped traversal path"
[ ! -e "${S_OPT}/etc/evil_upd" ] || fail "Scenario 27b: updater must NOT write outside rule-set/"
pass "Scenario 27: Path-traversal rejection in Mihomo rule-providers & dual-core atomic aegis-xkeen-update.sh passed"

# ===========================================================================
# Scenario 28: Fresh-install & stock-stub rollback fail-safe passthrough +
#              --pc-bootstrap-opkg on-router short-circuit
# ===========================================================================
# 28a: Fresh install (xkeen absent before stage1; mock xkeen -i seeds empty {}
#      comment stubs in 04_outbounds.json & 05_routing.json) -> --abort
setup_sandbox "s28a_fresh_abort_passthrough"
rm -f "${S_OPT}/sbin/xkeen" "${S_OPT}/sbin/xray" "${S_OPT}/etc/init.d/S05xkeen"
rm -f "${S_OPT}/etc/xray/configs/"*.json
make_payload_json "${CASE_DIR}/p28a.json" "all" "hybrid" 0
make_bundle "${CASE_DIR}/p28a.json" "${CASE_DIR}/b28a.aegis" "V1"

_rc=0
run_setup --lazy --two-phase --stage1 --bundle "${CASE_DIR}/b28a.aegis" \
    >"${CASE_DIR}/s1.out" 2>"${CASE_DIR}/s1.err" || _rc=$?
assert_eq "$_rc" "0" "Scenario 28a: fresh --stage1 must exit 0 (stderr: $(cat "${CASE_DIR}/s1.err"))"

assert_eq "$(jq -r '.was_installed' "${S_OPT}/backups/aegis-xkeen/latest/manifest.json")" "false" \
    "Scenario 28a: manifest must record was_installed=false"
assert_eq "$(jq -r '.had_xray_configs' "${S_OPT}/backups/aegis-xkeen/latest/manifest.json")" "false" \
    "Scenario 28a: manifest must record had_xray_configs=false on fresh install"
sh -n "${S_OPT}/bin/aegis-xkeen-rollback" || fail "Scenario 28a: generated rollback failed sh -n"
bash --posix -n "${S_OPT}/bin/aegis-xkeen-rollback" || fail "Scenario 28a: generated rollback failed bash --posix -n"

_rc=0
run_setup --abort >"${CASE_DIR}/ab.out" 2>"${CASE_DIR}/ab.err" || _rc=$?
assert_eq "$_rc" "0" "Scenario 28a: --abort must exit 0 (stderr: $(cat "${CASE_DIR}/ab.err"))"
assert_eq "$(cat "${S_STATE}/xray_running")" "0" "Scenario 28a: XKeen must be stopped after rollback"
[ ! -f "${S_OPT}/etc/xray/dat/aegis-site.dat" ] || fail "Scenario 28a: aegis-site.dat must be removed on fresh-install rollback"
[ ! -f "${S_OPT}/etc/xray/dat/aegis-ip.dat" ] || fail "Scenario 28a: aegis-ip.dat must be removed on fresh-install rollback"
[ ! -f "${S_OPT}/etc/xray/configs/00_observatory.json" ] || fail "Scenario 28a: 00_observatory.json must not linger"
[ ! -f "${S_OPT}/etc/xray/configs/02_dns.json" ] || fail "Scenario 28a: 02_dns.json must not linger"

assert_eq "$(mode_str "${S_OPT}/etc/xray/configs/04_outbounds.json")" "-rw-------" \
    "Scenario 28a: fail-safe 04_outbounds.json must be 0600"
for _cf644 in 01_log.json 03_inbounds.json 05_routing.json 06_policy.json; do
    assert_eq "$(mode_str "${S_OPT}/etc/xray/configs/${_cf644}")" "-rw-r--r--" \
        "Scenario 28a: fail-safe ${_cf644} must be 0644"
done
jq -e '(.outbounds | map(.protocol) | index("freedom")) != null' "${S_OPT}/etc/xray/configs/04_outbounds.json" >/dev/null \
    || fail "Scenario 28a: fail-safe 04_outbounds.json must contain a freedom (direct) outbound"
assert_file_not_contains "${S_OPT}/etc/xray/configs/04_outbounds.json" "11111111-2222-3333-4444-555555555555" \
    "Scenario 28a: fail-safe 04_outbounds.json must contain zero VPN UUID secrets"
assert_file_not_contains "${S_OPT}/etc/xray/configs/04_outbounds.json" "vpn.example.com" \
    "Scenario 28a: fail-safe 04_outbounds.json must contain zero VPN host secrets"
jq -e '(.routing.rules | map(select(.outboundTag == "direct")) | length) >= 1' "${S_OPT}/etc/xray/configs/05_routing.json" >/dev/null \
    || fail "Scenario 28a: fail-safe 05_routing.json must route traffic to direct"
assert_file_not_contains "${S_OPT}/etc/xray/configs/05_routing.json" "ext:aegis-" \
    "Scenario 28a: fail-safe 05_routing.json must have zero ext:aegis-*.dat dependencies"
for _jf in "${S_OPT}/etc/xray/configs/"*.json; do
    [ -e "$_jf" ] || continue
    jq -e . "$_jf" >/dev/null || fail "Scenario 28a: invalid JSON left in ${_jf}"
done

# 28a-fallback: Running rollback when 01_log.json is missing and 03_inbounds.json is empty {}
#               must execute the hardcoded 4-inbound & log fallback heredocs and leave no .aegis-rb-xcfg.* dir
rm -f "${S_OPT}/etc/xray/configs/01_log.json"
printf '{}\n' > "${S_OPT}/etc/xray/configs/03_inbounds.json"
PATH="${S_BIN}:${PATH}" MOCK_STATE="$S_STATE" MOCK_LOG="$S_LOG" \
    "${S_OPT}/bin/aegis-xkeen-rollback" >"${CASE_DIR}/rb_fb.out" 2>"${CASE_DIR}/rb_fb.err" \
    || fail "Scenario 28a-fallback: rollback failed: $(cat "${CASE_DIR}/rb_fb.err")"
assert_eq "$(jq -r '.inbounds | length' "${S_OPT}/etc/xray/configs/03_inbounds.json")" "4" \
    "Scenario 28a-fallback: empty {} 03_inbounds.json must trigger 4-inbound fallback"
assert_eq "$(mode_str "${S_OPT}/etc/xray/configs/03_inbounds.json")" "-rw-r--r--" \
    "Scenario 28a-fallback: fallback 03_inbounds.json must be 0644"
assert_eq "$(jq -r '.log.loglevel' "${S_OPT}/etc/xray/configs/01_log.json")" "warning" \
    "Scenario 28a-fallback: missing 01_log.json must trigger warning log fallback"
_rb_left="$(find "${S_TMP}" -maxdepth 1 -name '.aegis-rb-xcfg.*' 2>/dev/null || true)"
assert_eq "$_rb_left" "" "Scenario 28a-fallback: no leftover .aegis-rb-xcfg.* temp dir allowed"

# 28b: Pre-installed XKeen with inline-comment & UTF-8 BOM stock {} stubs -> --abort
setup_sandbox "s28b_stock_stub_abort"
printf '\357\273\277// Создайте файл по ссылке\n{ // inline comment\n}\n' > "${S_OPT}/etc/xray/configs/04_outbounds.json"
printf '/* block comment */\n{ // empty routing\n}\n' > "${S_OPT}/etc/xray/configs/05_routing.json"
make_payload_json "${CASE_DIR}/p28b.json" "all" "hybrid" 0
make_bundle "${CASE_DIR}/p28b.json" "${CASE_DIR}/b28b.aegis" "V1"

_rc=0
run_setup --lazy --two-phase --stage1 --bundle "${CASE_DIR}/b28b.aegis" \
    >"${CASE_DIR}/s1.out" 2>"${CASE_DIR}/s1.err" || _rc=$?
assert_eq "$_rc" "0" "Scenario 28b: stock-stub --stage1 must exit 0 (stderr: $(cat "${CASE_DIR}/s1.err"))"
assert_eq "$(jq -r '.was_installed' "${S_OPT}/backups/aegis-xkeen/latest/manifest.json")" "true" \
    "Scenario 28b: manifest must record was_installed=true"
assert_eq "$(jq -r '.had_xray_configs' "${S_OPT}/backups/aegis-xkeen/latest/manifest.json")" "false" \
    "Scenario 28b: BOM/inline-comment/block-comment {} stub must record had_xray_configs=false"

_rc=0
run_setup --abort >"${CASE_DIR}/ab.out" 2>"${CASE_DIR}/ab.err" || _rc=$?
assert_eq "$_rc" "0" "Scenario 28b: --abort must exit 0"
jq -e '(.outbounds | map(.protocol) | index("freedom")) != null' "${S_OPT}/etc/xray/configs/04_outbounds.json" >/dev/null \
    || fail "Scenario 28b: stock-stub rollback must leave fail-safe freedom outbound instead of empty {}"

# 28d: Split -confdir custom file (empty 04_outbounds.json + custom 04_custom.json) MUST be preserved on rollback!
setup_sandbox "s28d_split_confdir_preserve"
printf '// empty stub\n{\n}\n' > "${S_OPT}/etc/xray/configs/04_outbounds.json"
printf '{"outbounds":[{"tag":"custom-split","protocol":"freedom"}]}\n' > "${S_OPT}/etc/xray/configs/04_custom.json"
ORIG_28D_CUSTOM_SHA="$(sha256_of "${S_OPT}/etc/xray/configs/04_custom.json")"
make_payload_json "${CASE_DIR}/p28d.json" "all" "hybrid" 0
make_bundle "${CASE_DIR}/p28d.json" "${CASE_DIR}/b28d.aegis" "V1"
_rc=0
run_setup --lazy --two-phase --stage1 --bundle "${CASE_DIR}/b28d.aegis" \
    >"${CASE_DIR}/s1.out" 2>"${CASE_DIR}/s1.err" || _rc=$?
assert_eq "$_rc" "0" "Scenario 28d: split-confdir --stage1 must exit 0 (stderr: $(cat "${CASE_DIR}/s1.err"))"
assert_eq "$(jq -r '.had_xray_configs' "${S_OPT}/backups/aegis-xkeen/latest/manifest.json")" "true" \
    "Scenario 28d: split-confdir with 04_custom.json must record had_xray_configs=true"
_rc=0
run_setup --abort >"${CASE_DIR}/ab.out" 2>"${CASE_DIR}/ab.err" || _rc=$?
assert_eq "$_rc" "0" "Scenario 28d: --abort must exit 0"
assert_eq "$(sha256_of "${S_OPT}/etc/xray/configs/04_custom.json")" "$ORIG_28D_CUSTOM_SHA" \
    "Scenario 28d: custom split file 04_custom.json must be restored byte-for-byte"

# 28e: Legacy manifest (no had_xray_configs key) restores xray_configs; fresh Mihomo rollback (no xray bin) writes 0 xray files
setup_sandbox "s28e_legacy_and_mihomo_rollback"
printf '{"sentinel":"legacy-manifest-xray"}\n' > "${S_OPT}/etc/xray/configs/04_outbounds.json"
chmod 600 "${S_OPT}/etc/xray/configs/04_outbounds.json"
ORIG_28E_SHA="$(sha256_of "${S_OPT}/etc/xray/configs/04_outbounds.json")"
make_payload_json "${CASE_DIR}/p28e.json" "all" "hybrid" 0
make_bundle "${CASE_DIR}/p28e.json" "${CASE_DIR}/b28e.aegis" "V1"
run_setup --lazy --two-phase --stage1 --bundle "${CASE_DIR}/b28e.aegis" >/dev/null 2>"${CASE_DIR}/s1.err" \
    || fail "Scenario 28e: legacy --stage1 failed: $(cat "${CASE_DIR}/s1.err")"
_mf28e="${S_OPT}/backups/aegis-xkeen/latest/manifest.json"
jq 'del(.had_xray_configs)' "$_mf28e" > "${_mf28e}.tmp" && mv -f "${_mf28e}.tmp" "$_mf28e" && chmod 600 "$_mf28e"
run_setup --abort >/dev/null 2>"${CASE_DIR}/ab.err" || fail "Scenario 28e: legacy --abort failed"
assert_eq "$(sha256_of "${S_OPT}/etc/xray/configs/04_outbounds.json")" "$ORIG_28E_SHA" \
    "Scenario 28e: legacy manifest without had_xray_configs must still restore xray_configs byte-for-byte"

# Fresh Mihomo install (no xray binary) -> --abort must NOT synthesize Xray configs
setup_sandbox "s28e_fresh_mihomo_abort"
rm -f "${S_OPT}/sbin/xkeen" "${S_OPT}/sbin/xray" "${S_OPT}/sbin/mihomo" "${S_OPT}/sbin/yq" "${S_OPT}/etc/init.d/S05xkeen"
rm -f "${S_OPT}/etc/xray/configs/"*.json "${S_OPT}/etc/mihomo/config.yaml"
write_sample_mihomo_yaml "${CASE_DIR}/config28m.yaml"
make_mihomo_payload_json "${CASE_DIR}/p28m.json" "${CASE_DIR}/config28m.yaml" "all" "hybrid"
make_bundle "${CASE_DIR}/p28m.json" "${CASE_DIR}/b28m.aegis" "V1"
_rc=0
run_setup --lazy --two-phase --stage1 --bundle "${CASE_DIR}/b28m.aegis" \
    >"${CASE_DIR}/s1m.out" 2>"${CASE_DIR}/s1m.err" || _rc=$?
assert_eq "$_rc" "0" "Scenario 28e-mihomo: fresh mihomo --stage1 must exit 0 (stderr: $(cat "${CASE_DIR}/s1m.err"))"
run_setup --abort >/dev/null 2>"${CASE_DIR}/abm.err" || fail "Scenario 28e-mihomo: --abort failed"
[ ! -f "${S_OPT}/etc/xray/configs/04_outbounds.json" ] \
    || fail "Scenario 28e-mihomo: fresh mihomo rollback (xray absent) must NOT fabricate Xray configs"

# 28c: --pc-bootstrap-opkg short-circuits immediately when run on router (AEGIS_FORCE_ON_ROUTER=1)
_s28c_bin="${CASE_DIR}/bin28c"
mkdir -p "$_s28c_bin"
cat > "${_s28c_bin}/ssh" <<'EOF'
#!/bin/sh
echo "BUG: ssh must not be invoked when on router" >&2
exit 99
EOF
chmod 755 "${_s28c_bin}/ssh"
_rc=0
PATH="${_s28c_bin}:${PATH}" AEGIS_FORCE_ON_ROUTER=1 \
    sh "$SETUP_SCRIPT" --pc-bootstrap-opkg --host 192.168.1.1 --port 222 \
    >"${CASE_DIR}/b28c.out" 2>"${CASE_DIR}/b28c.err" || _rc=$?
assert_eq "$_rc" "0" "Scenario 28c: --pc-bootstrap-opkg must exit 0 without calling ssh on router (stderr: $(cat "${CASE_DIR}/b28c.err"))"

pass "Scenario 28: Fresh-install & stock-stub rollback write fail-safe direct passthrough configs + --pc-bootstrap-opkg skips on router"

# ===========================================================================
# Scenario 29 (S1): Direct core binary validation (xray run -test / mihomo -t)
#                   defeats upstream XKeen 2.2 xkeen -xtest/-mtest always-0 bug
# ===========================================================================
setup_sandbox "s29_direct_core_validation"
printf '1\n' > "${S_STATE}/xray_running"
printf '{"sentinel":"orig-s29-outb"}\n' > "${S_OPT}/etc/xray/configs/04_outbounds.json"
chmod 600 "${S_OPT}/etc/xray/configs/04_outbounds.json"
printf '{"sentinel":"orig-s29-rout"}\n' > "${S_OPT}/etc/xray/configs/05_routing.json"
make_payload_json "${CASE_DIR}/p29.json" "device" "hybrid" 0
make_bundle "${CASE_DIR}/p29.json" "${CASE_DIR}/b29.aegis" "V1"
run_setup --lazy --two-phase --stage1 --bundle "${CASE_DIR}/b29.aegis" >"${CASE_DIR}/s1.out" 2>"${CASE_DIR}/s1.err" \
    || fail "Scenario 29: initial stage1 failed: $(cat "${CASE_DIR}/s1.err")"
run_setup --commit >/dev/null 2>"${CASE_DIR}/c.err" || fail "Scenario 29: initial commit failed"

# 29a: Xray updater restores backup .dat when xkeen -xtest exits 0 but xray run -test exits 1
_upd_sh="${S_OPT}/bin/aegis-xkeen-update.sh"
node -e '
const fs = require("node:fs");
const vm = require("node:vm");
const ctx = { window: {}, globalThis: null, TextEncoder, TextDecoder, btoa, atob };
ctx.globalThis = ctx;
vm.runInNewContext(fs.readFileSync(process.argv[1], "utf8"), ctx);
const cfg = ctx.window.AegisCfg;
const parsed = cfg.parseProxyUri("vless://11111111-2222-4333-8444-555555555555@203.0.113.77:443?type=tcp&security=reality&flow=xtls-rprx-vision&pbk=TEST_S29_PBK_1234567&sid=abcd1234&sni=example.org#NL");
const one = cfg.buildXkeenMihomoOneshot({ nodes: [parsed.node], lists: ["yandex"], act: "direct", pubBase: "https://mock.aegis.test/" });
const unpacked = cfg.unpackXkeenBundle(one.bundle.text);
process.stdout.write(unpacked.payload.files["aegis-xkeen-update.sh"]);
' "${REPO_ROOT}/configurator.js" > "$_upd_sh"
chmod 755 "$_upd_sh"
printf 'OLD-GOOD-SITE-DAT\n' > "${S_OPT}/etc/xray/dat/aegis-site.dat"
printf 'OLD-GOOD-IP-DAT\n' > "${S_OPT}/etc/xray/dat/aegis-ip.dat"
printf 'BROKEN-NEW-SITE-DAT\n' > "${S_STATE}/new_site.dat"
printf 'BROKEN-NEW-IP-DAT\n' > "${S_STATE}/new_ip.dat"
_new_site_sha="$(sha256_of "${S_STATE}/new_site.dat")"
_new_ip_sha="$(sha256_of "${S_STATE}/new_ip.dat")"
_s29_bin="${CASE_DIR}/bin29"
mkdir -p "$_s29_bin"
cat > "${_s29_bin}/curl" <<EOF
#!/bin/sh
_out=""
_url=""
while [ \$# -gt 0 ]; do
    case "\$1" in
        -o) _out="\$2"; shift 2 ;;
        http://*|https://*) _url="\$1"; shift ;;
        *) shift ;;
    esac
done
case "\$_url" in
    *aegis-site.dat.sha256) printf '%s  aegis-site.dat\n' "${_new_site_sha}" > "\$_out" ;;
    *aegis-ip.dat.sha256)   printf '%s  aegis-ip.dat\n' "${_new_ip_sha}" > "\$_out" ;;
    *aegis-site.dat)        cp "${S_STATE}/new_site.dat" "\$_out" ;;
    *aegis-ip.dat)          cp "${S_STATE}/new_ip.dat" "\$_out" ;;
    *aegis-yandex-domain.txt) printf '+.broken.example\n' > "\$_out" ;;
    *) exit 22 ;;
esac
exit 0
EOF
chmod 755 "${_s29_bin}/curl"

# Ensure xkeen -xtest / -mtest ALWAYS exit 0 while xray_test_fail=1
rm -f "${S_STATE}/xtest_fail" "${S_STATE}/mtest_fail"
: > "${S_STATE}/xray_test_fail"
: > "${S_LOG}/xkeen.log"
_rc=0
PATH="${_s29_bin}:${S_BIN}:${PATH}" AEGIS_OPT="$S_OPT" AEGIS_TMP="$S_TMP" MOCK_STATE="$S_STATE" MOCK_LOG="$S_LOG" \
    sh "$_upd_sh" >"${CASE_DIR}/upd_x.out" 2>"${CASE_DIR}/upd_x.err" || _rc=$?
[ "$_rc" -ne 0 ] || fail "Scenario 29a: updater must fail when xray run -test fails even if xkeen -xtest exits 0"
assert_file_contains "${S_OPT}/etc/xray/dat/aegis-site.dat" "OLD-GOOD-SITE-DAT" "Scenario 29a: updater must restore previous aegis-site.dat"
assert_file_not_contains "${S_LOG}/xkeen.log" "-restart" "Scenario 29a: updater must NOT restart xkeen after xray run -test failure"

# 29b: Rollback with was_running=true stays STOPPED when xray run -test fails even though xkeen -xtest exits 0
: > "${S_LOG}/xkeen.log"
_rc=0
PATH="${S_BIN}:${PATH}" AEGIS_OPT="$S_OPT" AEGIS_TMP="$S_TMP" MOCK_STATE="$S_STATE" MOCK_LOG="$S_LOG" \
    "${S_OPT}/bin/aegis-xkeen-rollback" >"${CASE_DIR}/rb_x.out" 2>"${CASE_DIR}/rb_x.err" || _rc=$?
assert_eq "$_rc" "0" "Scenario 29b: rollback itself must exit 0 while leaving broken core stopped"
assert_file_not_contains "${S_LOG}/xkeen.log" "-start" "Scenario 29b: rollback must NOT start xkeen when xray run -test fails"
assert_eq "$(cat "${S_STATE}/xray_running")" "0" "Scenario 29b: xray must stay stopped after failed rollback validation"
rm -f "${S_STATE}/xray_test_fail"

# 29c: Mihomo updater restores backup rule-set when xkeen -mtest exits 0 but mihomo -t exits 1
mkdir -p "${S_OPT}/etc/mihomo/rule-set"
cat > "${S_OPT}/etc/mihomo/config.yaml" <<'EOF'
proxies:
  - { name: p1, type: vless, server: 1.2.3.4, port: 443, uuid: 11111111-2222-3333-4444-555555555555 }
rule-providers:
  aegis-yandex-domain:
    type: http
    behavior: domain
    format: text
    url: https://raw.githubusercontent.com/anten-ka/aegis/main/mihomo/yandex-domain.txt
    path: ./rule-set/aegis-yandex-domain.txt
    interval: 86400
EOF
chmod 600 "${S_OPT}/etc/mihomo/config.yaml"
printf '+.old-good-yandex.ru\n' > "${S_OPT}/etc/mihomo/rule-set/aegis-yandex-domain.txt"
sed 's/^name_client=.*/name_client="mihomo"/' "${S_OPT}/etc/init.d/S05xkeen" > "${S_OPT}/etc/init.d/S05xkeen.tmp"
mv -f "${S_OPT}/etc/init.d/S05xkeen.tmp" "${S_OPT}/etc/init.d/S05xkeen"
chmod 755 "${S_OPT}/etc/init.d/S05xkeen"
write_mock_mihomo "${S_OPT}/sbin/mihomo"
write_mock_yq "${S_OPT}/sbin/yq"
: > "${S_STATE}/mihomo_test_fail"
: > "${S_LOG}/xkeen.log"
_rc=0
PATH="${_s29_bin}:${S_BIN}:${PATH}" AEGIS_OPT="$S_OPT" AEGIS_TMP="$S_TMP" MOCK_STATE="$S_STATE" MOCK_LOG="$S_LOG" \
    sh "$_upd_sh" >"${CASE_DIR}/upd_m.out" 2>"${CASE_DIR}/upd_m.err" || _rc=$?
[ "$_rc" -ne 0 ] || fail "Scenario 29c: updater must fail when mihomo -t fails even if xkeen -mtest exits 0"
assert_file_contains "${S_OPT}/etc/mihomo/rule-set/aegis-yandex-domain.txt" "+.old-good-yandex.ru" "Scenario 29c: updater must restore previous mihomo rule-set"
assert_file_not_contains "${S_LOG}/xkeen.log" "-restart" "Scenario 29c: updater must NOT restart xkeen after mihomo -t failure"
rm -f "${S_STATE}/mihomo_test_fail"
pass "Scenario 29 (S1): Direct xray run -test & mihomo -t gates caught broken updates/rollback even when xkeen -xtest/-mtest exited 0"

# ===========================================================================
# Scenario 30 (S2 + S3 + N11 + Nit 1 + Nit 4): JSONC comments + .xkeen.policy
#             array + real KeeneticOS NDMS 5.01.C.9.0-0 / 4.03.C.10.0-0 block
#             + low-RAM warning + Mihomo rule-set cron log + Netfilter UI path
# ===========================================================================
setup_sandbox "s30_s2_s3_n11"
# 30a (S2): Commented xkeen.json with array .xkeen.policy + gh_proxy + rci_token
printf '\357\273\277// XKeen 2.2 JSONC header comment\n{\n  /* block comment */\n  "xkeen": {\n    "rci_token": "SUPER_SECRET_RCI_TOKEN_999",\n    "policy": [{"name": "gaming", "port": "443"}],\n    "gh_proxy": "https://secret-jsonc-ghproxy.example/"\n  }\n}\n' > "${S_OPT}/etc/xkeen/xkeen.json"
chmod 600 "${S_OPT}/etc/xkeen/xkeen.json"
# Seed low RAM (128 MB total, 0 swap) to exercise N11
cat > "${S_PROC}/meminfo" <<'EOF'
MemTotal:       131072 kB
MemAvailable:    20480 kB
SwapTotal:           0 kB
EOF
make_payload_json "${CASE_DIR}/p30.json" "device" "hybrid" 0
make_bundle "${CASE_DIR}/p30.json" "${CASE_DIR}/b30.aegis" "V1"
_rc=0
run_setup --lazy --two-phase --stage1 --bundle "${CASE_DIR}/b30.aegis" >"${CASE_DIR}/s1.out" 2>"${CASE_DIR}/s1.err" || _rc=$?
assert_eq "$_rc" "0" "Scenario 30a: commented xkeen.json with array .xkeen.policy must succeed (stderr: $(cat "${CASE_DIR}/s1.err"))"
assert_eq "$(jq -r '.xkeen.gh_proxy' "${S_OPT}/etc/xkeen/xkeen.json")" "https://secret-jsonc-ghproxy.example/" "Scenario 30a: JSONC xkeen.json must preserve gh_proxy without wiping"
assert_eq "$(jq -r '.xkeen.policy[0].name' "${S_OPT}/etc/xkeen/xkeen.json")" "gaming" "Scenario 30a: JSONC xkeen.json must preserve .xkeen.policy array"
assert_file_contains "${S_LOG}/ndmc.log" "ip policy Policy0 description xkeen" "Scenario 30a: POLICY_NAME must remain 'xkeen' (not array JSON)"
assert_file_contains "${CASE_DIR}/s1.err" "geoblock" "Scenario 30a (N11): low-RAM warning must mention geoblock/refilter/swap"
assert_file_not_contains "${CASE_DIR}/s1.err" "61 КБ" "Scenario 30a (N11): low-RAM warning must NOT contain stale '61 КБ'"
assert_file_contains "${CASE_DIR}/s1.err" "[✓] Прошивка NDMS и локальный API роутера (RCI)" "Scenario 30a (#261): Stage-1 must print final readiness checklist"
run_setup --commit >/dev/null 2>"${CASE_DIR}/c.err" || fail "Scenario 30a: commit failed"

# Commented 04_outbounds.json + commented xkeen.json secret redaction in aegis-xkeen-diag
printf '// user JSONC comment\n{"outbounds":[{"tag":"proxy","protocol":"vless","settings":{"address":"jsonc-vps.secret.example","port":443,"id":"99999999-8888-7777-6666-555555555555"}}]}\n' > "${S_OPT}/etc/xray/configs/04_outbounds.json"
chmod 600 "${S_OPT}/etc/xray/configs/04_outbounds.json"
printf '// comment\n{"xkeen":{"rci_token":"SUPER_SECRET_RCI_TOKEN_999","policy":[{"name":"g"}],"policy_name":"bad|inject\\nline","gh_proxy":"https://secret-jsonc-ghproxy.example/"}}\n' > "${S_OPT}/etc/xkeen/xkeen.json"
chmod 600 "${S_OPT}/etc/xkeen/xkeen.json"
PATH="${S_BIN}:${PATH}" AEGIS_OPT="$S_OPT" AEGIS_TMP="$S_TMP" MOCK_STATE="$S_STATE" MOCK_LOG="$S_LOG" \
    "${S_OPT}/bin/aegis-xkeen-diag" > "${CASE_DIR}/diag30.out" 2>"${CASE_DIR}/diag30.err" \
    || fail "Scenario 30a: aegis-xkeen-diag failed on JSONC files"
assert_file_not_contains "${CASE_DIR}/diag30.out" "jsonc-vps.secret.example" "Scenario 30a: diag must redact VPS host from JSONC 04_outbounds.json"
assert_file_not_contains "${CASE_DIR}/diag30.out" "99999999-8888-7777-6666-555555555555" "Scenario 30a: diag must redact UUID from JSONC 04_outbounds.json"
assert_file_not_contains "${CASE_DIR}/diag30.out" "secret-jsonc-ghproxy.example" "Scenario 30a: diag must redact gh_proxy from JSONC xkeen.json"
assert_file_contains "${CASE_DIR}/diag30.out" "policy (xkeen):" "Scenario 30a: diag must reject malformed policy_name with | / newline and fall back to xkeen"

# 30b (S3): Real KeeneticOS .release normalization (5.01.C.9.0-0 & 4.03.C.10.0-0 blocked; 5.01.C.10.0-0 & 5.02.C.0.0-0 pass)
for _blk_rel in "5.01.C.9.0-0" "4.03.C.10.0-0"; do
    setup_sandbox "s30b_blk_${_blk_rel}"
    printf '%s\n' "$_blk_rel" > "${S_STATE}/ndms_release"
    make_payload_json "${CASE_DIR}/p.json" "device" "hybrid" 0
    make_bundle "${CASE_DIR}/p.json" "${CASE_DIR}/b.aegis" "V1"
    _rc=0
    run_setup --lazy --two-phase --stage1 --bundle "${CASE_DIR}/b.aegis" >"${CASE_DIR}/out" 2>"${CASE_DIR}/err" || _rc=$?
    [ "$_rc" -ne 0 ] || fail "Scenario 30b: NDMS ${_blk_rel} must hard-fail preflight"
    [ ! -f "${S_LOG}/xkeen.log" ] || fail "Scenario 30b: NDMS ${_blk_rel} must make 0 mutations"
done
for _ok_rel in "5.01.C.10.0-0" "5.02.C.0.0-0"; do
    setup_sandbox "s30b_ok_${_ok_rel}"
    printf '%s\n' "$_ok_rel" > "${S_STATE}/ndms_release"
    case "$_ok_rel" in 5.01.*) printf '0\n' > "${S_STATE}/require_rci_token" ;; esac
    make_payload_json "${CASE_DIR}/p.json" "device" "hybrid" 0
    make_bundle "${CASE_DIR}/p.json" "${CASE_DIR}/b.aegis" "V1"
    _rc=0
    run_setup --lazy --two-phase --stage1 --bundle "${CASE_DIR}/b.aegis" >"${CASE_DIR}/out" 2>"${CASE_DIR}/err" || _rc=$?
    assert_eq "$_rc" "0" "Scenario 30b: NDMS ${_ok_rel} must pass preflight (stderr: $(cat "${CASE_DIR}/err"))"
    run_setup --commit >/dev/null 2>&1 || true
done

# 30c (Nit 1 + Nit 4 + #261 missing ip6tables/if_inet6 gate)
setup_sandbox "s30c_nit4_netfilter"
: > "${S_STATE}/lsmod"
printf 'multiport\n' > "${S_PROC}/net/ip_tables_matches"
rm -f "${S_SYS}/lib/modules/4.9-ndm-5/xt_comment.ko"
make_payload_json "${CASE_DIR}/p.json" "device" "hybrid" 0
make_bundle "${CASE_DIR}/p.json" "${CASE_DIR}/b.aegis" "V1"
_rc=0
run_setup --lazy --two-phase --stage1 --bundle "${CASE_DIR}/b.aegis" >"${CASE_DIR}/out" 2>"${CASE_DIR}/err" || _rc=$?
[ "$_rc" -ne 0 ] || fail "Scenario 30c: missing xt_comment must fail preflight"
assert_file_contains "${CASE_DIR}/err" "Управление -> Общие настройки" "Scenario 30c (Nit 4): Netfilter hint must say 'Управление -> Общие настройки'"
assert_file_not_contains "${CASE_DIR}/err" "Параметры системы" "Scenario 30c (Nit 4): stale 'Параметры системы' must be gone"

setup_sandbox "s30c_ipv6_gate"
rm -f "${S_BIN}/ip6tables" "${S_PROC}/net/if_inet6"
make_payload_json "${CASE_DIR}/p.json" "device" "hybrid" 0
make_bundle "${CASE_DIR}/p.json" "${CASE_DIR}/b.aegis" "V1"
_rc=0
run_setup --lazy --two-phase --stage1 --bundle "${CASE_DIR}/b.aegis" >"${CASE_DIR}/out" 2>"${CASE_DIR}/err" || _rc=$?
[ "$_rc" -ne 0 ] || fail "Scenario 30c: missing ip6tables & if_inet6 must fail preflight"
assert_file_contains "${CASE_DIR}/err" "Протокол IPv6" "Scenario 30c (#261): missing IPv6/ip6tables must fail preflight with IPv6 component guidance"

# Mihomo cron message says rule-set (Nit 1)
setup_sandbox "s30c_mihomo_cron"
write_sample_mihomo_yaml "${CASE_DIR}/mh30.yaml"
make_mihomo_payload_json "${CASE_DIR}/pm30.json" "${CASE_DIR}/mh30.yaml"
make_bundle "${CASE_DIR}/pm30.json" "${CASE_DIR}/bm30.aegis" "V1"
run_setup --lazy --two-phase --stage1 --bundle "${CASE_DIR}/bm30.aegis" >/dev/null 2>"${CASE_DIR}/s1.err" \
    || fail "Scenario 30c: mihomo stage1 failed: $(cat "${CASE_DIR}/s1.err")"
run_setup --commit >"${CASE_DIR}/c.out" 2>"${CASE_DIR}/c.err" || fail "Scenario 30c: mihomo commit failed"
assert_file_contains "${CASE_DIR}/c.err" "Автообновление rule-set и cron" "Scenario 30c (Nit 1): Mihomo cron log must say 'rule-set', not '.dat'"
pass "Scenario 30 (S2+S3+N11+Nit1+Nit4+#261): JSONC/array policy, NDMS 5.01.C.9.0-0/4.03.C.10.0-0 block, low-RAM copy, Mihomo rule-set & IPv6 preflight passed"

# ===========================================================================
# Scenario 31 (S4 + N1 + N4): No-controlling-TTY (setsid) piped stdin +
#             stray bare Enter does NOT auto-commit + policy exit-20 restores
#             already-running core + canary timeout rolls back start_auto="on"
# ===========================================================================
# 31a: Detached session (no controlling TTY via Python os.setsid) + stray bare Enter '\n' rolls back; '\n\ny\n' commits
setup_sandbox "s31a_setsid_enter"
make_payload_json "${CASE_DIR}/p.json" "device" "hybrid" 0
make_bundle "${CASE_DIR}/p.json" "${CASE_DIR}/b.aegis" "V1"
_rc=0
PATH="${S_BIN}:${PATH}" \
AEGIS_OPT="$S_OPT" AEGIS_TMP="$S_TMP" AEGIS_NDMC="${S_BIN}/ndmc" \
AEGIS_RCI_BASE="http://127.0.0.1:79" \
AEGIS_PROC_MEMINFO="${S_PROC}/meminfo" AEGIS_PROC_MOUNTS="${S_PROC}/mounts" \
AEGIS_KERNEL_RELEASE_FILE="${S_PROC}/osrelease" AEGIS_PROC_NET_DIR="${S_PROC}/net" \
AEGIS_SYS_MOD_ROOT="$S_SYS" AEGIS_SKIP_UID_CHECK=1 AEGIS_CANARY_SECONDS=5 \
MOCK_STATE="$S_STATE" MOCK_LOG="$S_LOG" SSH_CLIENT="192.168.1.50 54321 222" \
python3 -c '
import os, subprocess, sys
p = subprocess.run(
    ["sh", sys.argv[1], "--lazy", "--bundle", sys.argv[2]],
    input=b"\n",
    preexec_fn=os.setsid,
    stdout=open(sys.argv[3], "wb"),
    stderr=open(sys.argv[4], "wb"),
)
sys.exit(p.returncode)
' "$SETUP_SCRIPT" "${CASE_DIR}/b.aegis" "${CASE_DIR}/out1" "${CASE_DIR}/err1" || _rc=$?
[ "$_rc" -ne 0 ] || fail "Scenario 31a: stray bare Enter in single-phase --lazy --bundle must NOT auto-commit"
assert_file_not_contains "${CASE_DIR}/err1" "/dev/tty" "Scenario 31a (S4): must not fail with ENXIO /dev/tty error in detached setsid"
assert_file_contains "${CASE_DIR}/err1" "Пустой Enter проигнорирован" "Scenario 31a (N1): must explicitly ignore empty Enter"
assert_eq "$(cat "${S_STATE}/xray_running")" "0" "Scenario 31a: stray Enter + EOF must roll back and stop XKeen"

# Now feed '\n\nДа\n' (mobile auto-capitalized Cyrillic 'Да' after stray Enters) and ' Yes \n' under setsid -> both must commit cleanly!
for _confirm_tok in "Да" " Yes "; do
    printf '0\n' > "${S_STATE}/xray_running"
    _rc=0
    PATH="${S_BIN}:${PATH}" \
    AEGIS_OPT="$S_OPT" AEGIS_TMP="$S_TMP" AEGIS_NDMC="${S_BIN}/ndmc" \
    AEGIS_RCI_BASE="http://127.0.0.1:79" \
    AEGIS_PROC_MEMINFO="${S_PROC}/meminfo" AEGIS_PROC_MOUNTS="${S_PROC}/mounts" \
    AEGIS_KERNEL_RELEASE_FILE="${S_PROC}/osrelease" AEGIS_PROC_NET_DIR="${S_PROC}/net" \
    AEGIS_SYS_MOD_ROOT="$S_SYS" AEGIS_SKIP_UID_CHECK=1 AEGIS_CANARY_SECONDS=5 \
    MOCK_STATE="$S_STATE" MOCK_LOG="$S_LOG" SSH_CLIENT="192.168.1.50 54321 222" \
    python3 -c '
import os, subprocess, sys
p = subprocess.run(
    ["sh", sys.argv[1], "--lazy", "--bundle", sys.argv[2]],
    input=("\n\n" + sys.argv[5] + "\n").encode("utf-8"),
    preexec_fn=os.setsid,
    stdout=open(sys.argv[3], "wb"),
    stderr=open(sys.argv[4], "wb"),
)
sys.exit(p.returncode)
' "$SETUP_SCRIPT" "${CASE_DIR}/b.aegis" "${CASE_DIR}/out2" "${CASE_DIR}/err2" "$_confirm_tok" || _rc=$?
    assert_eq "$_rc" "0" "Scenario 31a (#281 #2): '\\n\\n${_confirm_tok}\\n' under setsid must commit cleanly (stderr: $(cat "${CASE_DIR}/err2"))"
    assert_eq "$(cat "${S_STATE}/xray_running")" "1" "Scenario 31a (#281 #2): '${_confirm_tok}' after stray Enter must leave XKeen running"
done

# 31b (N4a): Policy exit 20 when XKeen was ALREADY running restores previous config & running state
setup_sandbox "s31b_exit20_running_restore"
printf '1\n' > "${S_STATE}/xray_running"
printf '{"sentinel":"pre-exit20-running-cfg"}\n' > "${S_OPT}/etc/xray/configs/04_outbounds.json"
chmod 600 "${S_OPT}/etc/xray/configs/04_outbounds.json"
make_payload_json "${CASE_DIR}/p.json" "device" "hybrid" 0
make_bundle "${CASE_DIR}/p.json" "${CASE_DIR}/b.aegis" "V1"
_rc=0
TEST_SSH_CLIENT="fd00::99 54321 222" run_setup --lazy --two-phase --stage1 --bundle "${CASE_DIR}/b.aegis" \
    >"${CASE_DIR}/out" 2>"${CASE_DIR}/err" || _rc=$?
assert_eq "$_rc" "20" "Scenario 31b: unconfirmed caller MAC must exit 20"
assert_file_contains "${CASE_DIR}/out" "__AEGIS_POLICY_MANUAL__" "Scenario 31b: must print __AEGIS_POLICY_MANUAL__"
assert_file_contains "${CASE_DIR}/err" "повторите команду установки" "Scenario 31b: must advise re-running install command (not bare xkeen -start)"
assert_file_contains "${S_OPT}/etc/xray/configs/04_outbounds.json" "pre-exit20-running-cfg" "Scenario 31b: must roll back to previous config when XKeen was already running"
assert_eq "$(cat "${S_STATE}/xray_running")" "1" "Scenario 31b: previously running XKeen must remain restored and running"

# 31c (N4b): Canary timeout restores previous configs even when start_auto="on" predated the run
setup_sandbox "s31c_canary_autostart_rollback"
sed 's/^start_auto=.*/start_auto="on"/' "${S_OPT}/etc/init.d/S05xkeen" > "${S_OPT}/etc/init.d/S05xkeen.tmp"
mv -f "${S_OPT}/etc/init.d/S05xkeen.tmp" "${S_OPT}/etc/init.d/S05xkeen"
chmod 755 "${S_OPT}/etc/init.d/S05xkeen"
printf '{"sentinel":"pre-canary-autostart-cfg"}\n' > "${S_OPT}/etc/xray/configs/04_outbounds.json"
chmod 600 "${S_OPT}/etc/xray/configs/04_outbounds.json"
make_payload_json "${CASE_DIR}/p.json" "device" "hybrid" 0
make_bundle "${CASE_DIR}/p.json" "${CASE_DIR}/b.aegis" "V1"
AEGIS_CANARY_SECONDS=2 run_setup --lazy --two-phase --stage1 --bundle "${CASE_DIR}/b.aegis" \
    >"${CASE_DIR}/out" 2>"${CASE_DIR}/err" || fail "Scenario 31c: stage1 failed"
_w31=0
while [ -f "${S_TMP}/.aegis-canary-armed" ] && [ "$_w31" -lt 8 ]; do
    sleep 1
    _w31=$((_w31 + 1))
done
[ ! -f "${S_TMP}/.aegis-canary-armed" ] || fail "Scenario 31c: canary must disarm after firing"
assert_file_contains "${S_OPT}/etc/xray/configs/04_outbounds.json" "pre-canary-autostart-cfg" "Scenario 31c: canary watchdog must roll back uncommitted configs under pre-existing start_auto=on"

# 31d (#282 W2.2): SIGHUP immunity on xkeen -start (stage1 & rollback) — child spawned by xkeen must survive kill -HUP!
setup_sandbox "s31d_sighup_immunity"
printf '1\n' > "${S_STATE}/xray_running"
printf '{"sentinel":"pre-sighup-cfg"}\n' > "${S_OPT}/etc/xray/configs/04_outbounds.json"
chmod 600 "${S_OPT}/etc/xray/configs/04_outbounds.json"
# Wrap mock xkeen so -start spawns a real background sleeper that only survives SIGHUP if SIG_IGN was inherited
mv -f "${S_OPT}/sbin/xkeen" "${S_OPT}/sbin/xkeen.orig"
cat > "${S_OPT}/sbin/xkeen" <<EOF
#!/bin/sh
if [ "\${1:-}" = "-start" ] || [ "\${1:-}" = "-restart" ]; then
    sleep 30 >/dev/null 2>&1 &
    printf '%s\n' "\$!" > "${S_STATE}/hup_child.pid"
fi
exec "${S_OPT}/sbin/xkeen.orig" "\$@"
EOF
chmod 755 "${S_OPT}/sbin/xkeen"
make_payload_json "${CASE_DIR}/p.json" "device" "hybrid" 0
make_bundle "${CASE_DIR}/p.json" "${CASE_DIR}/b.aegis" "V1"
run_setup --lazy --two-phase --stage1 --bundle "${CASE_DIR}/b.aegis" >"${CASE_DIR}/s1.out" 2>"${CASE_DIR}/s1.err" \
    || fail "Scenario 31d: stage1 failed: $(cat "${CASE_DIR}/s1.err")"
_hup_pid="$(cat "${S_STATE}/hup_child.pid" 2>/dev/null || true)"
[ -n "$_hup_pid" ] || fail "Scenario 31d: mock xkeen -start must record child PID"
kill -HUP "$_hup_pid" 2>/dev/null || true
sleep 1
kill -0 "$_hup_pid" 2>/dev/null || fail "Scenario 31d (#282 W2.2): child spawned by xkeen -start died on SIGHUP (SIG_IGN not inherited!)"
kill "$_hup_pid" 2>/dev/null || true
# Also verify aegis-xkeen-rollback -start inherits SIG_IGN for SIGHUP
rm -f "${S_STATE}/hup_child.pid"
run_setup --abort >"${CASE_DIR}/ab.out" 2>"${CASE_DIR}/ab.err" || fail "Scenario 31d: abort/rollback failed"
_hup_rb="$(cat "${S_STATE}/hup_child.pid" 2>/dev/null || true)"
[ -n "$_hup_rb" ] || fail "Scenario 31d: rollback xkeen -start must record child PID"
kill -HUP "$_hup_rb" 2>/dev/null || true
sleep 1
kill -0 "$_hup_rb" 2>/dev/null || fail "Scenario 31d (#282 W2.2): child spawned by rollback xkeen -start died on SIGHUP"
kill "$_hup_rb" 2>/dev/null || true
pass "Scenario 31 (S4+N1+N4+#281+#282): setsid no-TTY, stray Enter, Да/Yes confirm, exit-20 restore, canary rollback & SIGHUP immunity passed"

# ===========================================================================
# Scenario 32 (N2 + #260 Stage 0 + #261 Readiness Checklist):
#             Dropbear client error/hostkey handling, --verify-auth fast-path,
#             0a gateway discovery, 0b port 22->222, 0c web auth + ipv6 gate,
#             0d OPKG SSH password confusion guard + [Enter = keenetic] + SSH_ASKPASS
# ===========================================================================
# 32a (N2): Dropbear pc_ssh_port_open ('Error resolving', 'Host key mismatch for') & plain-host known_hosts clearing
setup_pc_case "s32a_dropbear_gaps"
cat > "${PC_BIN}/ssh" <<'EOF'
#!/bin/sh
for _a in "$@"; do
    [ "$_a" = "-V" ] && { echo "Dropbear SSH client v2024.86" >&2; exit 0; }
done
case "${MOCK_DB_MODE:-ok}" in
    resolve_err)
        echo "ssh: Exited: Error resolving 'bad.invalid' port '222'" >&2
        exit 1
        ;;
    mismatch)
        echo "Host key mismatch for 192.168.10.1" >&2
        exit 1
        ;;
    *)
        exit 0
        ;;
esac
EOF
chmod 755 "${PC_BIN}/ssh"
_db_kh="${PC_CASE}/db_known_hosts"
printf '192.168.10.1 ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIOMqqnkVzrm0SdG6UOoqKLsabgH5C9okWi0dh2l9GKJl\n' > "$_db_kh"
jq -n --arg sf "$PC_SSH_STATE" '{ssh_state_file:$sf, ftp_enabled:false}' > "${PC_CASE}/cfg.json"
start_mock_ndms "${PC_CASE}/cfg.json"
# Error resolving must be treated as port-closed (not open), so it tries Web-API (fails with invalid creds -> non-zero, proves it did NOT silently skip OPKG!)
_rc=0
MOCK_DB_MODE="resolve_err" AEGIS_NDM_LOGIN="admin" AEGIS_NDM_PASS="wrong" \
    run_pc_bootstrap >"${PC_CASE}/db1.out" 2>"${PC_CASE}/db1.err" || _rc=$?
[ "$_rc" -ne 0 ] || fail "Scenario 32a: Dropbear 'Error resolving' must NOT be treated as open SSH port"
assert_file_contains "${PC_CASE}/db1.err" "подключаюсь к веб-API" "Scenario 32a: Dropbear 'Error resolving' must fall through to Web-API"
# Host key mismatch for Dropbear on port 222 clears plain host 192.168.10.1 when accepted
cat > "${PC_BIN}/ssh" <<'EOF'
#!/bin/sh
for _a in "$@"; do
    [ "$_a" = "-V" ] && { echo "Dropbear SSH client v2024.86" >&2; exit 0; }
done
if grep -q '^192\.168\.10\.1 ' "${AEGIS_KNOWN_HOSTS_FILE}" 2>/dev/null; then
    echo "Host key mismatch for 192.168.10.1" >&2
    exit 1
fi
exit 0
EOF
chmod 755 "${PC_BIN}/ssh"
_rc=0
PATH="${PC_BIN}:${PATH}" AEGIS_KNOWN_HOSTS_FILE="$_db_kh" AEGIS_ACCEPT_CHANGED_HOSTKEY=1 \
    sh "$SETUP_SCRIPT" --pc-bootstrap-opkg --host 192.168.10.1 --port 222 \
    >"${PC_CASE}/db2.out" 2>"${PC_CASE}/db2.err" || _rc=$?
assert_eq "$_rc" "0" "Scenario 32a: Dropbear 'Host key mismatch for' with accept must clear plain host & exit 0 (stderr: $(cat "${PC_CASE}/db2.err"))"
assert_file_not_contains "$_db_kh" "192.168.10.1 " "Scenario 32a: Dropbear known_hosts clear must remove plain host entry on port 222"
stop_mock_ndms

# 32b (#260 + #261): Full Stage 0 (--verify-auth):
#     - missing ipv6 component fails closed when declined
#     - with opkg,opkg-kmod-netfilter,ipv6:
#       0a gateway switch (192.168.1.99 -> 192.168.10.1) writes --out-host-file
#       0b port 22 -> 222 writes --out-port-file
#       0c wrong web password retry -> succeeds on attempt 2
#       0d admin-vs-root confusion guard -> then [Enter = keenetic] succeeds via SSH_ASKPASS -> writes --out-opkg-pass (0600, no trailing newline)
#       + internet check & [✓] Stage-0 checklist!
setup_pc_case "s32b_stage0_verify"
jq -n --arg sf "$PC_SSH_STATE" '{
    ssh_state_file: $sf,
    ftp_enabled: false,
    valid_user: "admin",
    valid_pass: "WebAdminPass!99",
    components: ["base", "opkg", "opkg-kmod-netfilter"]
}' > "${PC_CASE}/cfg_noipv6.json"
start_mock_ndms "${PC_CASE}/cfg_noipv6.json"
cat > "${PC_BIN}/ssh" <<'EOF'
#!/bin/sh
echo "ssh: connect to host 127.0.0.1 port 222: Connection refused" >&2
exit 255
EOF
chmod 755 "${PC_BIN}/ssh"
_rc=0
printf 'n\n' | PATH="${PC_BIN}:${PATH}" AEGIS_NDM_BASE_URL="http://127.0.0.1:${MOCK_HTTP_PORT}" \
    AEGIS_NDM_LOGIN="admin" AEGIS_NDM_PASS="WebAdminPass!99" AEGIS_VERIFY_PROMPT_STDIN=1 \
    sh "$SETUP_SCRIPT" --pc-bootstrap-opkg --host 127.0.0.1 --port 222 --verify-auth \
    >"${PC_CASE}/noipv6.out" 2>"${PC_CASE}/noipv6.err" || _rc=$?
[ "$_rc" -ne 0 ] || fail "Scenario 32b-1: missing ip6 in --verify-auth must fail closed when declined"
assert_file_contains "${PC_CASE}/noipv6.err" "Протокол IPv6 (ip6)" "Scenario 32b-1: must report missing ip6 component with [✗]"
stop_mock_ndms

# 32b-1b (#268 Bug #2): When components install returns status:error, components commit MUST NEVER be sent!
setup_pc_case "s32b_comp_install_err_nocommit"
jq -n --arg sf "$PC_SSH_STATE" '{
    ssh_state_file: $sf,
    ftp_enabled: false,
    valid_user: "admin",
    valid_pass: "WebAdminPass!99",
    components: ["base", "opkg", "opkg-kmod-netfilter"],
    fail_components_install: ["ip6"]
}' > "${PC_CASE}/cfg_failcomp.json"
start_mock_ndms "${PC_CASE}/cfg_failcomp.json"
cat > "${PC_BIN}/ssh" <<'EOF'
#!/bin/sh
echo "ssh: connect to host 127.0.0.1 port 222: Connection refused" >&2
exit 255
EOF
chmod 755 "${PC_BIN}/ssh"
_rc=0
PATH="${PC_BIN}:${PATH}" AEGIS_NDM_BASE_URL="http://127.0.0.1:${MOCK_HTTP_PORT}" \
    AEGIS_NDM_LOGIN="admin" AEGIS_NDM_PASS="WebAdminPass!99" AEGIS_AUTO_COMPONENTS=1 \
    sh "$SETUP_SCRIPT" --pc-bootstrap-opkg --host 127.0.0.1 --port 222 --verify-auth \
    >"${PC_CASE}/fc.out" 2>"${PC_CASE}/fc.err" || _rc=$?
[ "$_rc" -ne 0 ] || fail "Scenario 32b-1b: failed components install must exit non-zero"
assert_file_contains "${PC_CASE}/fc.err" "перезагрузка роутера НЕ запускалась" "Scenario 32b-1b: must explicitly report router was NOT rebooted"
assert_file_contains "${PC_MOCK}/rci_commands.log" "components install ip6" "Scenario 32b-1b: must attempt components install ip6"
assert_file_not_contains "${PC_MOCK}/rci_commands.log" "components commit" "Scenario 32b-1b (#268 Bug #2): must NEVER send components commit after failed components install"
stop_mock_ndms

# Now full happy Stage 0 with gateway switch (0a) + port 22->222 (0b) + web retry (0c) + admin/root confusion + Enter=keenetic (0d) + checklist (#261)
setup_pc_case "s32b_stage0_full"
jq -n --arg sf "$PC_SSH_STATE" '{
    ssh_state_file: $sf,
    ftp_enabled: false,
    valid_user: "admin",
    valid_pass: "WebAdminPass!99",
    components: ["base", "opkg", "opkg-kmod-netfilter", "ip6"]
}' > "${PC_CASE}/cfg_full.json"
start_mock_ndms "${PC_CASE}/cfg_full.json"

cat > "${PC_BIN}/ssh" <<'EOF'
#!/bin/sh
_port=""
_host=""
_batch=0
_cmd=""
while [ $# -gt 0 ]; do
    case "$1" in
        -V) echo "OpenSSH_9.8p1" >&2; exit 0 ;;
        -p) _port="$2"; shift ;;
        -o)
            case "$2" in
                BatchMode=yes) _batch=1 ;;
            esac
            shift
            ;;
        root@*) _host="${1#root@}"; shift; _cmd="$*"; break ;;
    esac
    shift
done
# Only 192.168.10.1:222 is open (192.168.1.99 is dead; port 22 is closed)
if [ "$_host" != "192.168.10.1" ] || [ "$_port" != "222" ]; then
    echo "ssh: connect to host ${_host} port ${_port}: Connection refused" >&2
    exit 255
fi
if [ "$_batch" -eq 1 ]; then
    echo "root@${_host}: Permission denied (publickey,password)." >&2
    exit 255
fi
# Password verification via SSH_ASKPASS!
[ -n "${SSH_ASKPASS:-}" ] && [ -x "${SSH_ASKPASS}" ] || { echo "BUG: SSH_ASKPASS not set" >&2; exit 99; }
_got_pw="$("$SSH_ASKPASS" "root@${_host}'s password: ")"
if [ "$_got_pw" != "keenetic" ]; then
    echo "Permission denied, please try again." >&2
    exit 255
fi
case "$_cmd" in
    *__AEGIS_INET_OK__*)
        echo "__AEGIS_INET_OK__"
        exit 0
        ;;
    *__AEGIS_SSH_OK__*)
        echo "__AEGIS_SSH_OK__"
        exit 0
        ;;
esac
exit 0
EOF
chmod 755 "${PC_BIN}/ssh"

_out_pw="${PC_CASE}/out_opkg.pw"
_out_h="${PC_CASE}/out.host"
_out_p="${PC_CASE}/out.port"
_rc=0
# Stdin sequence:
# 1) Gateway switch [Y/n]: "  Да  " (tests #281 #2 auto-capitalized Cyrillic + whitespace trim)
# 2) Web login attempt 1a: " admin " (tests #281 #5 whitespace trim) + "" empty pass -> warns once WITHOUT burning NDMS attempt!
# 3) Web login attempt 1b: "" (admin), wrong web pass "WrongWeb1" (attempt 1/2)
# 4) Web login attempt 2:  "" (admin), right web pass "WebAdminPass!99" (attempt 2/2 -> HTTP 200!)
# 5) OPKG SSH attempt 1: "WebAdminPass!99" (triggers admin-vs-root confusion guard!)
# 6) OPKG SSH attempt 2: "" (Enter = keenetic -> succeeds via SSH_ASKPASS!)
printf '  Да  \n admin \n\n\nWrongWeb1\n\nWebAdminPass!99\nWebAdminPass!99\n\n' \
    | env -u AEGIS_NDM_LOGIN -u AEGIS_NDM_PASS -u AEGIS_OPKG_PASS \
      PATH="${PC_BIN}:${PATH}" \
      AEGIS_NDM_BASE_URL="http://127.0.0.1:1" \
      AEGIS_PC_DEFAULT_GW="192.168.10.1" \
      AEGIS_NDM_GW_BASE_URL="http://127.0.0.1:${MOCK_HTTP_PORT}" \
      AEGIS_VERIFY_PROMPT_STDIN=1 \
      sh "$SETUP_SCRIPT" --pc-bootstrap-opkg --host 192.168.1.99 --port 22 --verify-auth \
          --out-opkg-pass "$_out_pw" --out-host-file "$_out_h" --out-port-file "$_out_p" \
          >"${PC_CASE}/s0.out" 2>"${PC_CASE}/s0.err" || _rc=$?
assert_eq "$_rc" "0" "Scenario 32b-2: full Stage 0 flow must succeed (stderr: $(cat "${PC_CASE}/s0.err"))"
assert_eq "$(cat "$_out_h")" "192.168.10.1" "Scenario 32b-2 (0a): --out-host-file must contain discovered gateway 192.168.10.1"
assert_eq "$(cat "$_out_p")" "222" "Scenario 32b-2 (0b): --out-port-file must contain switched port 222"
assert_eq "$(cat "$_out_pw")" "keenetic" "Scenario 32b-2 (0d): --out-opkg-pass must contain verified 'keenetic'"
assert_eq "$(wc -c < "$_out_pw" | tr -d ' ')" "8" "Scenario 32b-2 (0d): --out-opkg-pass must have no trailing newline"
assert_eq "$(mode_str "$_out_pw")" "-rw-------" "Scenario 32b-2 (0d): --out-opkg-pass must be mode 0600"
assert_file_contains "${PC_CASE}/s0.err" "Порт 22 — это системная консоль Keenetic CLI" "Scenario 32b-2 (0b): must print Russian port-22 warning"
assert_file_contains "${PC_CASE}/s0.err" "[ШАГ 1/2] Проверка паролей и готовности роутера" "Scenario 32b-2 (0c): must print Stage 0 banner"
assert_file_contains "${PC_CASE}/s0.err" "Пароль не введён" "Scenario 32b-2 (#281 #5): accidental empty Enter on web password must warn once without burning NDMS attempt"
assert_file_contains "${PC_CASE}/s0.err" "Вы ввели пароль от веб-панели роутера" "Scenario 32b-2 (0d): must trigger admin-vs-root confusion guard"
assert_file_contains "${PC_CASE}/s0.err" "Компоненты прошивки opkg, opkg-kmod-netfilter и ip6 (IPv6) установлены." "Scenario 32b-2 (#268 Bug #3): must log all 3 verified components including ip6"
assert_file_contains "${PC_CASE}/s0.err" "  [✓] Связь с роутером, прошивка NDMS и пароль веб-панели ... OK" "Scenario 32b-2 (#281 #8): Stage-0 checklist Line 2 must align at 64 cols"
assert_file_contains "${PC_CASE}/s0.err" "  [✓] Доступ SSH OPKG (root, порт 222) и пароль ............. OK" "Scenario 32b-2 (#281 #8): Stage-0 checklist Line 5 must align at 64 cols"
assert_file_contains "${PC_CASE}/s0.err" "[✓] Доступ роутера к интернету (DNS / HTTPS)" "Scenario 32b-2 (#261): must verify router internet over SSH"
stop_mock_ndms

# 32b-3 (#270): Fresh Entware router internet check with HTTP-only BusyBox wget (no curl, no ca-bundle, rejects https:// and --spider)
setup_pc_case "s32b_fresh_entware_wget"
jq -n --arg sf "$PC_SSH_STATE" '{
    ssh_state_file: $sf,
    ftp_enabled: false,
    valid_user: "admin",
    valid_pass: "WebAdminPass!99",
    components: ["base", "opkg", "opkg-kmod-netfilter", "ip6"]
}' > "${PC_CASE}/cfg_fresh.json"
start_mock_ndms "${PC_CASE}/cfg_fresh.json"
_fresh_rbin="${PC_CASE}/fresh_router_bin"
mkdir -p "$_fresh_rbin"
# Simulate real fresh Entware BusyBox wget: HTTP-only, rejects https:// and --spider!
cat > "${_fresh_rbin}/wget" <<'EOF'
#!/bin/sh
_got_http=0
for _wa in "$@"; do
    case "$_wa" in
        --spider) echo "wget: unrecognized option '--spider'" >&2; exit 1 ;;
        https://*) echo "wget: not an http or ftp url: ${_wa}" >&2; exit 1 ;;
        http://bin.entware.net*) _got_http=1 ;;
    esac
done
[ "$_got_http" -eq 1 ] && [ "${MOCK_WGET_OFFLINE:-0}" = "0" ] && exit 0
exit 1
EOF
chmod 755 "${_fresh_rbin}/wget"
cat > "${PC_BIN}/ssh" <<EOF
#!/bin/sh
_batch=0
_cmd=""
while [ \$# -gt 0 ]; do
    case "\$1" in
        -V) echo "OpenSSH_9.8p1" >&2; exit 0 ;;
        -o)
            case "\$2" in BatchMode=yes) _batch=1 ;; esac
            shift
            ;;
        root@*) shift; _cmd="\$*"; break ;;
    esac
    shift
done
if [ "\$_batch" -eq 1 ]; then
    echo "Permission denied (publickey,password)." >&2
    exit 255
fi
case "\$_cmd" in
    *__AEGIS_INET_OK__*)
        # Execute the REAL remote probe command under a PATH that has ONLY HTTP-only BusyBox wget (no curl, no nslookup!)
        PATH="${_fresh_rbin}" /bin/sh -c "\$_cmd"
        exit \$?
        ;;
    *__AEGIS_SSH_OK__*)
        echo "__AEGIS_SSH_OK__"
        exit 0
        ;;
esac
exit 0
EOF
chmod 755 "${PC_BIN}/ssh"
_rc=0
PATH="${PC_BIN}:${PATH}" AEGIS_NDM_BASE_URL="http://127.0.0.1:${MOCK_HTTP_PORT}" \
    AEGIS_NDM_LOGIN="admin" AEGIS_NDM_PASS="WebAdminPass!99" AEGIS_OPKG_PASS="keenetic" \
    sh "$SETUP_SCRIPT" --pc-bootstrap-opkg --host 127.0.0.1 --port 222 --verify-auth \
    >"${PC_CASE}/fw_ok.out" 2>"${PC_CASE}/fw_ok.err" || _rc=$?
assert_eq "$_rc" "0" "Scenario 32b-3 (#270): fresh Entware HTTP-only BusyBox wget must pass internet check (stderr: $(cat "${PC_CASE}/fw_ok.err"))"
assert_file_contains "${PC_CASE}/fw_ok.err" "[✓] Доступ роутера к интернету (DNS / HTTPS)" "Scenario 32b-3: must print Stage-0 checklist on fresh Entware"
# Also confirm fail-closed when HTTP wget fails (offline router) AND --out-opkg-pass is NOT written (#281 #7)!
_off_pw="${PC_CASE}/offline_opkg.pw"
rm -f "$_off_pw"
_rc=0
MOCK_WGET_OFFLINE=1 PATH="${PC_BIN}:${PATH}" AEGIS_NDM_BASE_URL="http://127.0.0.1:${MOCK_HTTP_PORT}" \
    AEGIS_NDM_LOGIN="admin" AEGIS_NDM_PASS="WebAdminPass!99" AEGIS_OPKG_PASS="keenetic" \
    sh "$SETUP_SCRIPT" --pc-bootstrap-opkg --host 127.0.0.1 --port 222 --verify-auth --out-opkg-pass "$_off_pw" \
    >"${PC_CASE}/fw_off.out" 2>"${PC_CASE}/fw_off.err" || _rc=$?
[ "$_rc" -ne 0 ] || fail "Scenario 32b-3: offline fresh Entware router must fail internet check"
assert_file_contains "${PC_CASE}/fw_off.err" "Доступ роутера к интернету (DNS / HTTPS) не подтверждён" "Scenario 32b-3: offline router must print clear [✗] internet error"
[ ! -s "$_off_pw" ] || fail "Scenario 32b-3 (#281 #7): --out-opkg-pass must NOT be written when router internet check fails"
stop_mock_ndms
pass "Scenario 32 (N2+#260+#261+#268+#270+#281): Dropbear, Stage 0 (0a-0d, ip6, split commit, empty-pw guard, post-inet pass write), fresh-Entware HTTP wget & 64-col checklists passed"

printf '\nALL %d/32 SCENARIOS PASSED (0 failures)\n' "$PASS_COUNT"
