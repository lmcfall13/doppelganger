# Evaluations for Doppelganger code-to-graph util

## Results:

| Run Number | Real Time | User Time | Sys Time  | Passed? |  Repo Name |   Input Tokens |   Output Tokens | Github Repo Link                          | Notes                                                                  |
|------------|-----------|-----------|-----------|---------|---------|---------|---------|-------------------------------------------|------------------------------------------------------------------------|
| 1          | 1m51.280s | 1m24.676s | 0m37.994s | Yes     | https://github.com/babel/babel/pull/13928 | Claude Code run without Doppelganger graph                             |
| 2          | 1m09.135s | 0m24.981s | 0m17.852s | Yes     | https://github.com/babel/babel/pull/13928 | Claude Code with access to Doppelganger graph                          |
| 3          | 0m56.508s | 0m11.561s | 0m16.389s | Yes     | https://github.com/babel/babel/pull/13928 | Claude Code with access to Doppelganger graph                          |
| 4          | 1m47.943s | 1m37.975s | 0m40.007  | Yes     | https://github.com/babel/babel/pull/13928 | Claude Code without access to Doppelganger graph                       |
| 5          | 0m40.393s | 0m10.295s | 0m16.361  | Yes     | https://github.com/babel/babel/pull/13928 | Claude Code without access to Doppelganger graph                       |
| 6          | 1m36.216s | 1m20/475s | 0m33.142s | Yes     | https://github.com/babel/babel/pull/13928 | Claude Code with access to Doppelganger graph, restarted Claude module |
| 7          | 0m35.324s | 0m6.183s | 0m10.130s | Yes     | docusaurus-10130 | Claude Code with graph |
| 7          | 0m53.508s | 20.208s | 12.489s | Yes     | docusaurus-10130 | Claude Code with graph |



### Big picture: replicate swe-bench setup on personal account on stanford farmshare. Run all SWE-bench-multilingual test cases with javascript/typescript

## Initial setup
Login to farmshare. From a terminal type <code> ssh sunetID@login.farmshare.stanford.edu </code>
Enter your password, complete Duo Mobile verification

### Set up local software
Create a venv and activate it. From inside the venv:
install python packages 
<code> pip install swebench </code>
<code> pip install datasets </code>

### Set up farmshare modules
<code> ml apptainer </code>
<code> ml claude-code </code>


## Trial run number 1: Use Claude code without Doppelganger to generate patches
### Sample Issue: https://github.com/babel/babel/pull/13928

Run <file> pull_file.py </file> to pull down the test case from github

Run a baseline test measuring if the code passes the eval (it should fail): 

<code> apptainer exec --writable instance_dir/ bash /eval.sh > test_output.log 2>&1 </code>

Check if you pass the SWE-Bench cases: <code> python3 test_results.py </code> --> should say Overall resolved: False 

Go to Claude code, and tell it to write a patch for the code. Paste in the bug description from the PR.

Once the patch is generated, make a note of where it's stored. Now move that patch into instance_dir

To add the patch to the repo: 
<code> apptainer exec --writable instance_dir/ bash -c "cd /testbed && git apply -v /<patch name>.patch" </code>

Run the tests again:

<code> apptainer exec --writable instance_dir/ bash /eval.sh > test_output.log 2>&1 </code> 

<code> python3 test_results.py --> should say Overall resolved: False </code>

To reset the git to what you pulled originally:
apptainer exec --writable instance_dir/ bash -c "cd /testbed && git checkout -- . && git clean -fd --exclude=node_modules"

Double-check it worked:
apptainer exec --writable instance_dir/ bash -c "cd /testbed && git status"


Miscellaneous:
see running processes: ps aux | grep -E "node|yarn|npm|babel"

to set up claude: ml claude-code; claude --> this brings up Claude GUI

put the patch in the instance_dir/testbed; then run this command: apptainer exec --writable instance_dir/ bash -c "cd /testbed && git apply -v /gold.patch"



## Trial run number 2: Use Claude code with Doppelganger to generate patches
Clean the repo

To reset the git to what you pulled originally:
<code> apptainer exec --writable instance_dir/ bash -c "cd /testbed && git checkout -- . && git clean -fd --exclude=node_modules" </code> 

Double-check it worked:
<code> apptainer exec --writable instance_dir/ bash -c "cd /testbed && git status" </code> 

Now, run this command:
<code>
time claude -p "Look at my codebase in instance_dir. I want you to fix the issue described in scripts/problem_statement.txt. Don't use any outside resources or the internet for this. Just look at what you can see from the codebase. Before you look at the codebase, look at scripts/babbel_graph1.json. This graph has a representation of the codebase. Try to use the graph to influence where you look to place your patch. Make a patch and call it claude_run4.patch, then add the patch to the scripts directory" --dangerously-skip-permissions
</code>

Run the tests again:

<code> apptainer exec --writable instance_dir/ bash /eval.sh > test_output.log 2>&1 </code> 

<code> python3 test_results.py  </code> --> should say Overall resolved: True


## Trial run 3: Use an open source model without Doppelganger graph
## Trial run 4: Use an open source model with Doppelganger graph

## Miscellaneous Commands

### Command to remove the patch from the test code:
apptainer exec --writable instance_dir/ bash -c "cd /testbed && git apply -R -v /gold.patch"


## Test Cases from SWE-Bench-Multilingual:

| Repository                | Language | Resolved | Unresolved | Resolution Rate |
|---------------------------|----------|----------|------------|-----------------|
| babel/babel               | JS/TS    | 0        | 5          | 0.0%            |
| facebook/docusaurus       | JS/TS    | 1        | 4          | 20.0%           |
| preactjs/preact           | JS/TS    | 5        | 12         | 29.4%           |
| immutable-js/immutable-js | JS/TS    | 1        | 1          | 50.0%           |
| axios/axios               | JS/TS    | 3        | 3          | 50.0%           |
| vuejs/core                | JS/TS    | 3        | 2          | 60.0%           |
| mrdoob/three.js           | JS/TS    | 2        | 1          | 66.7%           |

Docusaurus Test Cases
| ID Number                 | Hash          |
|---------------------------|---------------|
|         9897       | 0589b1475d56b0b541348aa56f201ec7c56c56d5    |
|     10130   | JS/TS    |
|     10309       | JS/TS    |
|  8927  | JS/TS    |
|       9183         | JS/TS    |

Docusaurus Results
| ID Number                | Passed? | Time | Input Tokens | Output Tokens | Graph Present |
|---------------------------|----------|----------|------------|------------|-----------------|
| 9897               | yes    | 51s        | 1320          |  4302 | yes            |
| 9897               | yes    | 1m11s        | 1318          |  6028 | no            |