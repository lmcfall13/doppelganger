# Process to set up evaluations
## Big picture: replicate swe-bench setup on personal account on stanford farmshare. Run all SWE-bench-multilingual test cases with javascript/typescript (generally not possible to separate them).

## Initial setup
Login to farmshare. From a terminal type <ssh sunetID@login.farmshare.stanford.edu>
Enter your password, complete Duo Mobile verification

### Set up initial modules - apptainer, tmux
pip install the swebench modules
pull down apptainer

TODO - list out appropriate git repos for the test cases we want to look at

### Set up and activate python venv


Sample Issue: https://github.com/babel/babel/pull/13928
## Trial run number 1: Use Claude code without Doppelganger to generate patches
Run pull_file.py to pull down the test case from github

Run a baseline test measuring if the code passes the eval (it should fail): 
apptainer exec --writable instance_dir/ bash /eval.sh > test_output.log 2>&1

Check if you pass the SWE-Bench cases: python3 test_results.py --> should say Overall resolved: False

Go to Claude code, and tell it to write a patch for the code. Paste in the bug description from the PR.

Once the patch is generated, make a note of where it's stored. Now move that patch into instance_dir
(NOT into instance_dir/testbed)

To add the patch to the repo: 
apptainer exec --writable instance_dir/ bash -c "cd /testbed && git apply -v /<patch name>.patch"

Run the tests again:
apptainer exec --writable instance_dir/ bash /eval.sh > test_output.log 2>&1
python3 test_results.py --> should say Overall resolved: False

To reset the git to what you pulled originally:
apptainer exec --writable instance_dir/ bash -c "cd /testbed && git checkout -- . && git clean -fd --exclude=node_modules"

Double-check it worked:
apptainer exec --writable instance_dir/ bash -c "cd /testbed && git status"




Miscellaneous:
see running processes: ps aux | grep -E "node|yarn|npm|babel"

to set up claude: ml claude-code; claude --> this brings up Claude GUI

put the patch in the instance_dir/testbed; then run this command: apptainer exec --writable instance_dir/ bash -c "cd /testbed && git apply -v /gold.patch"



## Trial run number 2: Use Claude code with Doppelganger to generate patches
## Trial run 3: Use an open source model without
## Trial run 4: Use an open source model with

### Command to remove the patch from the test code:
apptainer exec --writable instance_dir/ bash -c "cd /testbed && git apply -R -v /gold.patch"