from datasets import load_dataset
from swebench.harness.utils import make_test_spec
import argparse
import os
import sys
import subprocess


parser = argparse.ArgumentParser(description='Download a SWE-bench Multilingual test case.')
parser.add_argument('--repoId', required=True, help='Instance ID, e.g. babel__babel-13928')
args = parser.parse_args()
output_dir = args.repoId

#print(args.repoId)

ds = load_dataset('SWE-bench/SWE-bench_Multilingual', split='test')
matches = ds.filter(lambda x: x['instance_id'] == args.repoId)
if len(matches) == 0:
    sys.exit(f"No instance found with ID '{args.repoId}'")
instance = matches[0]

print(instance['repo'], instance['base_commit'])

with open('gold.patch', 'w') as f:
    f.write(instance['patch'])

spec = make_test_spec(instance)
print([f for f in dir(spec) if not f.startswith('_')])

with open('eval.sh', 'w') as f:
    f.write(spec.eval_script)

print("Wrote to:", os.path.abspath('eval.sh'))
print("Exists:", os.path.exists('eval.sh'))


docker_compatible_id = args.repoId.replace("__", "_1776_").lower()
image_url = f"docker://docker.io/swebench/sweb.eval.x86_64.{docker_compatible_id}:latest"
sif_path = f"{args.repoId}.sif"

print(f"\nPulling image: {image_url}")
print(f"Saving to: {os.path.abspath(sif_path)}")

result = subprocess.run(
    ["apptainer", "pull", sif_path, image_url],
    capture_output=False  # let apptainer's progress output stream live to your terminal
)

if result.returncode != 0:
    sys.exit(f"apptainer pull failed with exit code {result.returncode}")

print("Image pulled successfully:", os.path.abspath(sif_path))