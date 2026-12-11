import { runPipeline } from "@/lib/pipeline/run";

runPipeline(true)
  .then((result) => {
    console.log(JSON.stringify(result, null, 2));
    process.exit(result.status === "failed" ? 1 : 0);
  })
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
