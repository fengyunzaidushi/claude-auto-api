const { spawn, exec } = require("child_process");
const { promisify } = require("util");

const execAsync = promisify(exec);

/**
 * 设置Windows用户环境变量
 * @param {string} name - 环境变量名
 * @param {string} value - 环境变量值
 * @returns {Promise<boolean>} - 是否设置成功
 */
async function setUserEnvVar(name, value) {
  try {
    // 使用setx命令设置用户环境变量
    const command = `setx "${name}" "${value}"`;
    const { stdout, stderr } = await execAsync(command, { 
      encoding: "utf8",
      env: { ...process.env, LANG: 'en_US.UTF-8' }
    });

    // setx成功时可能返回中文或英文的成功信息
    const isSuccess = !stderr && (
      stdout.includes("SUCCESS") || 
      stdout.includes("成功") || 
      stdout.includes("已得到保存")
    );
    
    if (!isSuccess) {
      console.error(`设置环境变量 ${name} 失败:`, stdout, stderr);
    }
    
    return isSuccess;
  } catch (error) {
    console.error(`设置环境变量 ${name} 失败:`, error.message);
    return false;
  }
}

/**
 * 获取Windows用户环境变量
 * @param {string} name - 环境变量名
 * @returns {Promise<string|null>} - 环境变量值，如果不存在则返回null
 */
async function getUserEnvVar(name) {
  try {
    // 使用reg query命令查询用户环境变量
    const command = `reg query "HKCU\\Environment" /v "${name}"`;
    const { stdout } = await execAsync(command, { encoding: "utf8" });

    // 解析输出，提取环境变量值
    const lines = stdout.split("\n");
    for (const line of lines) {
      if (line.trim().startsWith(name)) {
        const parts = line.trim().split(/\s+/);
        if (parts.length >= 3) {
          // 返回第3部分及之后的内容（环境变量值可能包含空格）
          return parts.slice(2).join(" ");
        }
      }
    }
    return null;
  } catch (error) {
    // 如果环境变量不存在，reg query会返回错误，这是正常情况
    return null;
  }
}

/**
 * 删除Windows用户环境变量
 * @param {string} name - 环境变量名
 * @returns {Promise<boolean>} - 是否删除成功
 */
async function deleteUserEnvVar(name) {
  try {
    // 使用reg delete命令删除用户环境变量
    const command = `reg delete "HKCU\\Environment" /v "${name}" /f`;
    await execAsync(command, { encoding: "utf8" });
    return true;
  } catch (error) {
    console.error(`删除环境变量 ${name} 失败:`, error.message);
    return false;
  }
}

/**
 * 批量设置多个环境变量
 * @param {Object} envVars - 环境变量键值对对象
 * @returns {Promise<{success: string[], failed: string[]}>} - 设置结果
 */
async function setBatchUserEnvVars(envVars) {
  const success = [];
  const failed = [];

  for (const [name, value] of Object.entries(envVars)) {
    const result = await setUserEnvVar(name, value);
    if (result) {
      success.push(name);
    } else {
      failed.push(name);
    }
  }

  return { success, failed };
}

/**
 * 从API配置中提取并设置环境变量
 * @param {Object} apiConfig - API配置对象
 * @param {string} configName - 要应用的配置名称
 * @returns {Promise<{success: string[], failed: string[]}>} - 设置结果
 */
async function applyApiConfigToEnv(apiConfig, configName) {
  if (!apiConfig || !apiConfig[configName]) {
    throw new Error(`配置 ${configName} 不存在`);
  }

  const config = apiConfig[configName];
  const envVars = {};

  // 映射API配置字段到环境变量
  const fieldMappings = {
    url: "ANTHROPIC_BASE_URL",
    key: "ANTHROPIC_API_KEY",
    token: "ANTHROPIC_AUTH_TOKEN",
    model: "ANTHROPIC_MODEL",
    fast: "ANTHROPIC_SMALL_FAST_MODEL",
    timeout: "API_TIMEOUT_MS",
    tokens: "CLAUDE_CODE_MAX_OUTPUT_TOKENS",
    http: "HTTP_PROXY",
    https: "HTTPS_PROXY",
  };

  // 处理单一配置
  if (typeof config.url === "string") {
    for (const [field, envName] of Object.entries(fieldMappings)) {
      if (config[field] !== undefined) {
        envVars[envName] = String(config[field]);
      }
    }
  }
  // 处理多配置数组（使用第一个配置）
  else if (Array.isArray(config.url) && config.url.length > 0) {
    // 使用第一个URL配置
    envVars["CLAUDE_API_URL"] = config.url[0];

    // 如果有对应的token数组，使用第一个token
    if (Array.isArray(config.token) && config.token.length > 0) {
      envVars["CLAUDE_API_TOKEN"] = config.token[0];
    } else if (typeof config.token === "string") {
      envVars["CLAUDE_API_TOKEN"] = config.token;
    }

    // 处理其他字段
    for (const [field, envName] of Object.entries(fieldMappings)) {
      if (field !== "url" && field !== "token" && config[field] !== undefined) {
        envVars[envName] = String(config[field]);
      }
    }
  }

  // 设置配置名称到环境变量
  envVars["CLAUDE_CURRENT_CONFIG"] = configName;

  return await setBatchUserEnvVars(envVars);
}

module.exports = {
  setUserEnvVar,
  getUserEnvVar,
  deleteUserEnvVar,
  setBatchUserEnvVars,
  applyApiConfigToEnv,
};
