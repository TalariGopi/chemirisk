# Open points in the input table

Generated on 18 December 2026. Every item below is visible in the tool under Sources and can be edited by the user.

## Model assumptions (42)

- Cronobacter sakazakii, Butter, prevalence: value from the project data workbook, reference not located
- Cronobacter sakazakii, Butter, c_init: level recorded in the project workbook, source does not report counts
- Pseudomonas spp., Butter, c_init: below 100 CFU/g, as recorded in the project workbook
- Salmonella spp., Butter, c_init: value from the project data workbook, reference not located
- Shiga toxin-producing E. coli, Butter, c_init: value from the project data workbook, reference not located
- Clostridium, Cheese, prevalence: value from the project data workbook, reference not located
- Cronobacter sakazakii, Cheese, prevalence: value from the project data workbook, reference not located
- Cronobacter sakazakii, Cheese, c_init: value from the project data workbook, reference not located
- Escherichia coli, Cheese, prevalence: value from the project data workbook, reference not located
- Escherichia coli, Cheese, c_init: value from the project data workbook, reference not located
- Salmonella spp., Cheese, prevalence: value from the project data workbook, reference not located
- Clostridium, Cream, c_init: value from the project data workbook, reference not located
- Cronobacter sakazakii, Cream, c_init: no cream survey identified
- Pseudomonas spp., Cream, c_init: reported as below 10 CFU/g, taken as 0 to 1 log10 CFU/g
- Salmonella spp., Cream, c_init: value from the project data workbook, reference not located
- Staphylococcus, Cream, c_init: no dairy cream survey identified
- Clostridium, Milk, c_init: value from the project data workbook, reference not located
- Pseudomonas spp., Milk, prevalence: value from the project data workbook, reference not located
- Staphylococcus, Milk, prevalence: value from the project data workbook, reference not located
- *, Cheese, shelf_life: upper end of consumption window in Basak2024 Table 5
- *, Cream, c_max: same as milk (Basak2024 Table 5)
- *, Butter, c_max: below cheese MPD (Martinez-Rios 2020, 7.4) because growth is confined to water droplets
- Staphylococcus, *, pH_opt: neutral optimum, within textbook range 6-7
- Clostridium, *, pH_opt: neutral optimum
- Cronobacter sakazakii, *, pH_opt: centre of the near-optimal plateau
- Pseudomonas spp., *, pH_min: lower bound below the range with no pH effect
- Pseudomonas spp., *, pH_opt: neutral optimum
- Pseudomonas spp., *, pH_max: upper bound
- Pseudomonas spp., *, a_w_min: anchored on Li & Torres 1993
- Pseudomonas spp., *, endpoint_class: value from the project data workbook, reference not located
- Bacillus cereus, *, D_ref: value from the project data workbook, reference not located
- Bacillus cereus, *, T_ref: value from the project data workbook, reference not located
- Bacillus cereus, *, z_value: value from the project data workbook, reference not located
- *, Cream, serving_g: household measure 1 tbsp ~15 g as minimum; mode 2 tbsp; anchored on NANS medians for comparable foods
- Listeria innocua, Milk, prevalence: same as Listeria monocytogenes in this food
- Listeria innocua, Milk, c_init: same as Listeria monocytogenes in this food
- Listeria innocua, Cheese, prevalence: same as Listeria monocytogenes in this food
- Listeria innocua, Cheese, c_init: same as Listeria monocytogenes in this food
- Listeria innocua, Cream, prevalence: same as Listeria monocytogenes in this food
- Listeria innocua, Cream, c_init: same as Listeria monocytogenes in this food
- Listeria innocua, Butter, prevalence: same as Listeria monocytogenes in this food
- Listeria innocua, Butter, c_init: same as Listeria monocytogenes in this food

## Rows flagged in review (11)

- Escherichia coli, Butter, c_init: Meshref (2010): 60 samples of cooking butter in Egypt, 31.7% positive for E. coli. Counts were not re-read.
- Salmonella spp., Butter, prevalence: Rea, Cogan and Tobin (1992) surveyed raw milk in Ireland, not butter. Used here as a stand-in for butter made from such milk; the figure itself was not re-read.
- Staphylococcus, Butter, prevalence: Rahimi (2013) reports 5.3% for butter, matching this value; the number of butter samples is not in the abstract, so the nominal sample size stays.
- Staphylococcus, Butter, c_init: Meshref (2010): 60 samples of cooking butter in Egypt, 23.3% positive for S. aureus. Counts were not re-read.
- Listeria monocytogenes, Cream, prevalence: Rea, Cogan and Tobin (1992) surveyed raw milk in Ireland, not cream. Used here as a stand-in; the figure itself was not re-read.
- Listeria monocytogenes, Cream, c_init: Lewis et al. (2006) studied butter in the United Kingdom, not cream. Used here as a stand-in.
- Staphylococcus, Cream, prevalence: Rahimi (2013) reports 5.6% for cream, matching this value; the number of cream samples is not in the abstract, so the nominal sample size stays.
- Escherichia coli, Milk, prevalence: Steele et al. (1997) surveyed Ontario bulk tank milk. The 0.87% is for verocytotoxigenic E. coli, not generic E. coli; the sample count is not in the abstract.
- Listeria monocytogenes, Milk, prevalence: Waak et al. (2002) report 1.0% of 294 farm tank milks and 19.6% of dairy silo milks in Sweden. The 10% used here matches neither figure and needs a decision.
- Shiga toxin-producing E. coli, Milk, c_init: Tasse et al. (2022) studied Staphylococcus aureus in camel milk in Ethiopia; it does not report Shiga toxin-producing E. coli in cow milk.
- Staphylococcus, Milk, c_init: Tasse et al. (2022) report a mean of 4.83 log CFU/mL for Staphylococcus aureus in raw camel milk in Ethiopia. Camel milk stands in for cow milk here.

## Prevalence rows using a nominal sample size of 200 (32)

- Bacillus cereus, Butter
- Clostridium, Butter
- Cronobacter sakazakii, Butter
- Escherichia coli, Butter
- Listeria monocytogenes, Butter
- Pseudomonas spp., Butter
- Salmonella spp., Butter
- Shiga toxin-producing E. coli, Butter
- Staphylococcus, Butter
- Clostridium, Cheese
- Cronobacter sakazakii, Cheese
- Escherichia coli, Cheese
- Listeria monocytogenes, Cheese
- Pseudomonas spp., Cheese
- Salmonella spp., Cheese
- Staphylococcus, Cheese
- Bacillus cereus, Cream
- Clostridium, Cream
- Cronobacter sakazakii, Cream
- Escherichia coli, Cream
- Listeria monocytogenes, Cream
- Pseudomonas spp., Cream
- Salmonella spp., Cream
- Shiga toxin-producing E. coli, Cream
- Staphylococcus, Cream
- Bacillus cereus, Milk
- Clostridium, Milk
- Cronobacter sakazakii, Milk
- Escherichia coli, Milk
- Listeria monocytogenes, Milk
- Pseudomonas spp., Milk
- Staphylococcus, Milk
