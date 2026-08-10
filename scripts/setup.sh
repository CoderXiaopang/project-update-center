#!/usr/bin/env bash

set -euo pipefail

setup_script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
setup_repo_root="$(cd "${setup_script_dir}/.." && pwd)"
setup_mode="all"
setup_non_interactive="false"
setup_dry_run="false"
setup_port="${APP_PORT:-3000}"
setup_port_explicit="false"
setup_base_url=""
setup_base_url_explicit="false"

show_help() {
  cat <<'EOF'
项目更新中心一键安装脚本

用法：
  ./scripts/setup.sh [选项]

选项：
  --skill-only       只安装 Skill，连接已有更新中心
  --deploy-only      只部署 Docker 服务，不安装 Skill
  --base-url <URL>   Skill 使用的 API 地址，默认 http://127.0.0.1:<端口>/api
  --port <PORT>      Docker 对外端口，默认 3000
  --non-interactive  不询问配置，使用环境变量或自动生成安全默认值
  --dry-run          检查环境并展示计划，不执行部署或安装
  -h, --help         显示帮助

示例：
  ./scripts/setup.sh
  ./scripts/setup.sh --skill-only --base-url http://nas.example.com:3000/api
  ./scripts/setup.sh --deploy-only --port 8080
EOF
}

fail() {
  echo "错误：$*" >&2
  exit 1
}

require_command() {
  command -v "$1" >/dev/null 2>&1 || fail "缺少命令：$1"
}

read_env_value() {
  local env_key="$1"
  local env_file="$2"
  awk -v key="${env_key}" 'index($0, key "=") == 1 { print substr($0, length(key) + 2); exit }' "${env_file}"
}

write_env_value() {
  local env_key="$1"
  local env_value="$2"
  local env_file="$3"
  local temporary_file
  temporary_file="$(mktemp "${env_file}.XXXXXX")"
  awk -v key="${env_key}" -v value="${env_value}" '
    BEGIN { updated = 0 }
    index($0, key "=") == 1 { print key "=" value; updated = 1; next }
    { print }
    END { if (!updated) print key "=" value }
  ' "${env_file}" > "${temporary_file}"
  chmod 600 "${temporary_file}"
  mv "${temporary_file}" "${env_file}"
}

generate_secret() {
  if command -v openssl >/dev/null 2>&1; then
    openssl rand -hex 32
  else
    node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('hex'))"
  fi
}

prompt_value() {
  local prompt_text="$1"
  local default_value="$2"
  local entered_value=""
  if [[ "${setup_non_interactive}" == "true" ]]; then
    printf '%s' "${default_value}"
    return
  fi
  read -r -p "${prompt_text} [${default_value}]: " entered_value
  printf '%s' "${entered_value:-${default_value}}"
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --skill-only)
      [[ "${setup_mode}" == "all" ]] || fail "--skill-only 与其他模式参数不能同时使用"
      setup_mode="skill"
      shift
      ;;
    --deploy-only)
      [[ "${setup_mode}" == "all" ]] || fail "--deploy-only 与其他模式参数不能同时使用"
      setup_mode="deploy"
      shift
      ;;
    --base-url)
      [[ $# -ge 2 ]] || fail "--base-url 缺少值"
      setup_base_url="$2"
      setup_base_url_explicit="true"
      shift 2
      ;;
    --port)
      [[ $# -ge 2 ]] || fail "--port 缺少值"
      setup_port="$2"
      setup_port_explicit="true"
      shift 2
      ;;
    --non-interactive)
      setup_non_interactive="true"
      shift
      ;;
    --dry-run)
      setup_dry_run="true"
      shift
      ;;
    -h|--help)
      show_help
      exit 0
      ;;
    *)
      fail "无法识别的参数：$1"
      ;;
  esac
done

[[ "${setup_port}" =~ ^[0-9]+$ ]] || fail "端口必须是数字"
(( setup_port >= 1 && setup_port <= 65535 )) || fail "端口必须在 1～65535 之间"
if [[ -z "${setup_base_url}" ]]; then
  if [[ "${setup_mode}" == "skill" ]]; then
    setup_base_url="${UPDATE_CENTER_BASE_URL:-}"
    [[ -n "${setup_base_url}" ]] || fail "--skill-only 需要 --base-url 或 UPDATE_CENTER_BASE_URL"
  else
    setup_base_url="http://127.0.0.1:${setup_port}/api"
  fi
fi
setup_base_url="${setup_base_url%/}"
[[ "${setup_base_url}" =~ ^https?:// ]] || fail "API 地址必须以 http:// 或 https:// 开头"

require_command curl
require_command node
node -e "if(Number(process.versions.node.split('.')[0])<18)process.exit(1)" || fail "需要 Node.js 18 或更高版本"
if [[ "${setup_mode}" != "skill" ]]; then
  require_command docker
  docker compose version >/dev/null 2>&1 || fail "Docker Compose 不可用"
fi

skill_source="${setup_repo_root}/skill/project-update-center"
[[ -f "${skill_source}/SKILL.md" ]] || fail "找不到内置 Skill：${skill_source}"

if [[ "${setup_dry_run}" == "true" ]]; then
  echo "检查完成："
  echo "- 模式：${setup_mode}"
  echo "- Docker 端口：${setup_port}"
  echo "- API 地址：${setup_base_url}"
  echo "- Skill 来源：${skill_source}"
  echo "未执行任何修改。"
  exit 0
fi

admin_email="${ADMIN_EMAIL:-admin@example.com}"
admin_name="${ADMIN_NAME:-系统管理员}"
admin_password="${ADMIN_PASSWORD:-}"
generated_password="false"
env_file="${setup_repo_root}/.env"
existing_data_volume="false"

if [[ "${setup_mode}" != "skill" ]]; then
  if docker volume inspect project-update-center-data >/dev/null 2>&1; then
    existing_data_volume="true"
  fi
  if [[ ! -f "${env_file}" ]]; then
    admin_email="$(prompt_value '管理员邮箱' "${admin_email}")"
    admin_name="$(prompt_value '管理员名称' "${admin_name}")"
    if [[ -z "${admin_password}" && "${setup_non_interactive}" != "true" && "${existing_data_volume}" == "true" ]]; then
      read -r -s -p '检测到已有数据卷，请输入现有管理员密码: ' admin_password
      echo
    fi
    if [[ -z "${admin_password}" && "${existing_data_volume}" == "true" ]]; then
      fail "检测到已有数据卷但没有现有管理员密码，请设置 ADMIN_PASSWORD 后重试"
    fi
    if [[ -z "${admin_password}" && "${setup_non_interactive}" != "true" ]]; then
      read -r -s -p '管理员密码（留空自动生成）: ' admin_password
      echo
    fi
    if [[ -z "${admin_password}" ]]; then
      admin_password="$(generate_secret | cut -c1-20)"
      generated_password="true"
    fi
    [[ ${#admin_password} -ge 8 ]] || fail "管理员密码至少需要 8 位"
    jwt_secret="${JWT_SECRET:-$(generate_secret)}"
    umask 077
    {
      printf 'ADMIN_EMAIL=%s\n' "${admin_email}"
      printf 'ADMIN_PASSWORD=%s\n' "${admin_password}"
      printf 'ADMIN_NAME=%s\n' "${admin_name}"
      printf 'JWT_SECRET=%s\n' "${jwt_secret}"
      printf 'APP_PORT=%s\n' "${setup_port}"
    } > "${env_file}"
    echo "已创建受保护的 .env 配置。"
  else
    admin_email="$(read_env_value ADMIN_EMAIL "${env_file}")"
    admin_password="$(read_env_value ADMIN_PASSWORD "${env_file}")"
    if [[ "${setup_port_explicit}" == "true" ]]; then
      write_env_value APP_PORT "${setup_port}" "${env_file}"
    else
      setup_port="$(read_env_value APP_PORT "${env_file}")"
      setup_port="${setup_port:-3000}"
    fi
    [[ -n "${admin_email}" && -n "${admin_password}" ]] || fail ".env 缺少 ADMIN_EMAIL 或 ADMIN_PASSWORD"
    if [[ "${setup_base_url_explicit}" == "false" && "${setup_base_url}" =~ ^http://127\.0\.0\.1: ]]; then
      setup_base_url="http://127.0.0.1:${setup_port}/api"
    fi
    echo "检测到现有 .env，将保留原配置。"
  fi

  echo "正在构建并启动 Docker 服务……"
  (cd "${setup_repo_root}" && APP_PORT="${setup_port}" docker compose up -d --build)

  echo "正在等待健康检查……"
  service_ready="false"
  for _ in $(seq 1 40); do
    if curl -fsS --max-time 3 "${setup_base_url}/health" >/dev/null 2>&1; then
      service_ready="true"
      break
    fi
    sleep 1
  done
  [[ "${service_ready}" == "true" ]] || fail "服务未在预期时间内通过健康检查，请运行 docker compose logs"
  echo "Docker 服务已启动：${setup_base_url}"
fi

if [[ "${setup_mode}" != "deploy" ]]; then
  codex_home="${CODEX_HOME:-${HOME}/.codex}"
  skill_destination="${codex_home}/skills/project-update-center"
  mkdir -p "${skill_destination}"
  cp -R "${skill_source}/." "${skill_destination}/"
  chmod +x "${skill_destination}/scripts/update-center.mjs"
  echo "Skill 已安装：${skill_destination}"

  config_home="${XDG_CONFIG_HOME:-${HOME}/.config}"
  config_dir="${config_home}/project-update-center"
  config_file="${config_dir}/config.json"
  api_key=""
  if [[ "${setup_mode}" == "skill" || "${UPDATE_CENTER_BASE_URL:-}" == "${setup_base_url}" ]]; then
    api_key="${UPDATE_CENTER_API_KEY:-}"
  fi

  if [[ -z "${api_key}" && -f "${config_file}" ]]; then
    api_key="$(CONFIG_PATH="${config_file}" CONFIG_BASE_URL="${setup_base_url}" node -e "const fs=require('node:fs');try{const c=JSON.parse(fs.readFileSync(process.env.CONFIG_PATH,'utf8'));if(c.baseUrl===process.env.CONFIG_BASE_URL)process.stdout.write(c.apiKey||'')}catch{}")"
  fi

  if [[ -z "${api_key}" ]]; then
    [[ -n "${admin_email}" && -n "${admin_password}" ]] || fail "安装远程 Skill 时请先设置 UPDATE_CENTER_API_KEY"
    login_payload="$(LOGIN_EMAIL="${admin_email}" LOGIN_PASSWORD="${admin_password}" node -e "process.stdout.write(JSON.stringify({email:process.env.LOGIN_EMAIL,password:process.env.LOGIN_PASSWORD}))")"
    login_response="$(curl -fsS --max-time 15 -X POST "${setup_base_url}/auth/login" -H 'Content-Type: application/json' --data-binary "${login_payload}")" || fail "管理员登录失败，无法自动创建 API Key"
    jwt_token="$(printf '%s' "${login_response}" | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{try{process.stdout.write(JSON.parse(s).token||'')}catch{}})")"
    [[ -n "${jwt_token}" ]] || fail "登录响应中没有 JWT"
    key_response="$(curl -fsS --max-time 15 -X POST "${setup_base_url}/api-keys" -H "Authorization: Bearer ${jwt_token}" -H 'Content-Type: application/json' --data-binary '{"name":"Codex Skill"}')" || fail "API Key 创建失败"
    api_key="$(printf '%s' "${key_response}" | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{try{process.stdout.write(JSON.parse(s).key?.value||'')}catch{}})")"
    [[ -n "${api_key}" ]] || fail "创建响应中没有 API Key"
  fi

  mkdir -p "${config_dir}"
  umask 077
  CONFIG_PATH="${config_file}" CONFIG_BASE_URL="${setup_base_url}" CONFIG_API_KEY="${api_key}" node -e "const fs=require('node:fs');const value={baseUrl:process.env.CONFIG_BASE_URL,apiKey:process.env.CONFIG_API_KEY};fs.writeFileSync(process.env.CONFIG_PATH,JSON.stringify(value,null,2)+'\n',{mode:0o600})"
  chmod 600 "${config_file}"

  UPDATE_CENTER_BASE_URL="${setup_base_url}" UPDATE_CENTER_API_KEY="${api_key}" \
    node "${skill_destination}/scripts/update-center.mjs" projects >/dev/null
  echo "Skill 连接验证通过，配置已保存到：${config_file}"
fi

if [[ "${generated_password}" == "true" ]]; then
  echo "首次生成的管理员密码保存在 ${env_file}，该文件不会提交到 Git。"
fi
echo "安装完成。重新启动 Codex 或开始新任务后即可使用 \$project-update-center。"
