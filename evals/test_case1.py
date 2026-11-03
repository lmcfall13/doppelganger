from datasets import load_dataset

'''
ds = load_dataset('SWE-bench/SWE-bench_Multimodal', split='dev')
example = ds.filter(lambda x: x['instance_id'] == 'chartjs__Chart.js-10301')[0]

print("base_commit:", example['base_commit'])
print("repo:", example['repo'])
'''

ds = load_dataset('SWE-bench/SWE-bench_Multilingual', split='test')
grommet_instances = ds.filter(lambda x: 'grommet' in x['repo'])

print(f"Found {len(grommet_instances)} grommet instances")
for ex in grommet_instances:
    print(ex['instance_id'], '|', ex['base_commit'])