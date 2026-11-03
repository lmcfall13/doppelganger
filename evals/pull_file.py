from datasets import load_dataset
from swebench.harness.utils import make_test_spec
import os

ds = load_dataset('SWE-bench/SWE-bench_Multilingual', split='test')
##modify the instance_id to test a different use case. find use cases on documentation page
instance = ds.filter(lambda x: x['instance_id'] == 'babel__babel-13928')[0]

print(instance['repo'], instance['base_commit'])

with open('gold.patch', 'w') as f:
    f.write(instance['patch'])

spec = make_test_spec(instance)
print([f for f in dir(spec) if not f.startswith('_')])

with open('eval.sh', 'w') as f:
    f.write(spec.eval_script)

print("Wrote to:", os.path.abspath('eval.sh'))
print("Exists:", os.path.exists('eval.sh'))