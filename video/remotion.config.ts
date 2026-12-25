import { Config } from "@remotion/cli/config";

// The recordings are 3072 px wide: few tabs at once, or frame extraction times out.
Config.setConcurrency(4);
Config.setDelayRenderTimeoutInMilliseconds(180000);
Config.setOverwriteOutput(true);
